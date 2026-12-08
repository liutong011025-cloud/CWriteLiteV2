'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseCsv, parseTime } = require('./summarize-activity.cjs');
const { extract, imageType, main } = require('./extract-activity-characters.cjs');
const start = parseTime('2026-10-24T10:00:00', '--start'), end = parseTime('2026-10-24T11:00:00', '--end');
const headers = ['eventUid', 'username', 'userId', 'clientTsUTC', 'origin', 'eventId', 'functionalCode', 'recordingId', 'sequence', 'payload'];
let id = 0;
const event = (code, payload, patch = {}) => ({ eventUid: 'synthetic-' + ++id, username: 'alice', userId: 'user-a', clientTsUTC: '2026-10-24T02:15:00Z', origin: code === 'SYS_IMAGE_READY' ? 'system' : 'student', eventId: 'LITE_' + code, functionalCode: code, recordingId: 'test-batch', sequence: id, payload: JSON.stringify(payload), ...patch });
const portrait = (url, overrides = {}) => ({ status: 'received', requestId: 'client-request', serverRequestId: 'fal-request', requestContext: { stage: 'studio' }, result: { imageUrl: url }, description: 'MUST NOT EXPORT PROMPT', ...overrides });
const save = (url, overrides = {}) => ({ status: 'success', character: { id: 'character-a', name: 'Little "Bear"', imageUrl: url, spriteUrl: 'https://example.test/transparent.webp', description: 'MUST NOT EXPORT CHARACTER DESCRIPTION', ...overrides }, content: 'MUST NOT EXPORT STORY' });
const lastSave = event('PROD_CHARACTER_SAVE', save('https://example.test/new.webp'), { clientTsUTC: '2026-10-24T02:30:00Z' });
const rows = [
  event('PROD_CHARACTER_SAVE', save('https://example.test/old.webp')),
  lastSave,
  event('SYS_IMAGE_READY', portrait('https://example.test/old.webp')),
  event('SYS_IMAGE_READY', portrait('https://example.test/unsaved.webp')),
  event('SYS_IMAGE_READY', portrait('https://example.test/setting.webp', { requestContext: { stage: 'canvas' } })),
  event('SYS_IMAGE_READY', portrait('https://example.test/mock.webp', { mocked: true })),
  event('PROD_CHARACTER_SAVE', save('/dramacharacter/Fox Vendor.webp', { id: 'built-in-a' })),
  event('PROD_CHARACTER_SAVE', save('https://www.museaiwrite.com/dramacharacter/Fox%20Vendor.webp', { id: 'built-in-b' })),
  event('PROD_CHARACTER_SAVE', save('data:image/png;base64,abcd', { id: 'data-a' })),
  event('PROD_CHARACTER_SAVE', { ...save('https://example.test/failed.webp'), status: 'failed' }),
  event('PROD_CHARACTER_SAVE', save('https://example.test/tony.webp'), { username: 'Tony' }),
  event('PROD_CHARACTER_SAVE', save('https://example.test/outside.webp'), { clientTsUTC: '2026-10-24T01:59:59Z' }),
  event('PROD_CHARACTER_SAVE', save('https://example.test/other.webp', { spriteUrl: 'javascript:alert(1)' }), { username: 'bob' }),
];
const encode = data => '\uFEFF' + [headers, ...data.map(row => headers.map(key => row[key] ?? ''))].map(row => row.map(cell => '"' + String(cell).replace(/"/g, '""') + '"').join(',')).join('\r\n') + '\r\n';
const csv = encode(rows), parsed = parseCsv(csv);
const manifest = extract([{ path: 'one.csv', rows: parsed }, { path: 'duplicates.csv', rows: parseCsv(encode([lastSave])) }], start, end);
assert.equal(manifest.savedCharacterCount, 2);
assert.equal(manifest.savedCharacterUserCount, 2);
assert.equal(manifest.generatedWithoutSavedRecordCount, 1);
assert.equal(manifest.coverage.duplicateRows, 1);
assert.equal(manifest.coverage.priorSavedVersionsSuperseded, 1);
assert.equal(manifest.coverage.generatedRowsMatchedToSavedPortrait, 1);
assert.equal(manifest.coverage.excludedBuiltInRows, 2);
assert.equal(manifest.coverage.excludedDataUrlRows, 1);
assert.equal(manifest.coverage.excludedMockedRows, 1);
assert.equal(manifest.coverage.excludedNotStudioRows, 1);
assert.equal(manifest.coverage.excludedUnsuccessfulRows, 1);
assert.equal(manifest.coverage.invalidSpriteUrlsIgnored, 1);
assert.equal(manifest.savedCharacters[0].imageUrl, 'https://example.test/new.webp');
assert.equal(manifest.savedCharacters[0].selectedImageUrl, 'https://example.test/transparent.webp');
assert.equal(manifest.savedCharacters[1].selectedImageUrl, 'https://example.test/other.webp');
assert.equal(manifest.generatedWithoutSavedRecord[0].providerRequestId, 'fal-request');
assert.equal(manifest.generatedWithoutSavedRecord[0].characterName, null);
assert(!JSON.stringify(manifest).includes('MUST NOT EXPORT'));
assert.equal(imageType('https://name:secret@example.test/image.webp'), 'invalid');
assert.equal(imageType('https://example.test/dramacharacter/Fox.webp'), 'built_in');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cwrite-character-synthetic-'));
const input = path.join(directory, 'input.csv'); fs.writeFileSync(input, csv);
main(['--start', '2026-10-24T10:00:00', '--end', '2026-10-24T11:00:00', '--out', path.join(directory, 'out'), input]);
assert.equal(fs.readFileSync(input, 'utf8'), csv);
const jsonOutput = fs.readFileSync(path.join(directory, 'out', 'character-manifest.json'), 'utf8');
assert.equal(JSON.parse(jsonOutput).savedCharacterCount, 2);
assert(!jsonOutput.includes('MUST NOT EXPORT'));
assert(fs.readFileSync(path.join(directory, 'out', 'character-manifest.csv'), 'utf8').startsWith('\uFEFFsource,username'));
console.log('Synthetic image-manifest checks passed: duplicate last save, latest version, saved/unsaved pairing, studio filter, safe URLs, built-ins, mocks, prose exclusion and unchanged input.');
