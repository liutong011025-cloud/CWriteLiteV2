#!/usr/bin/env node
'use strict';

// Reads existing behavior CSV exports only. Does not download or generate images.
const fs = require('node:fs');
const path = require('node:path');
const { parseCsv, parseTime } = require('./summarize-activity.cjs');
const text = value => typeof value === 'string' ? value : '';
const beijing = timestamp => new Date(timestamp + 8 * 3600000).toISOString().replace('Z', '+08:00');
const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};

function imageType(value) {
  if (!value) return 'missing';
  if (/^data:/i.test(value)) return 'data_url';
  let pathname = value;
  try {
    const parsed = new URL(value);
    pathname = parsed.pathname;
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return 'invalid';
  } catch {
    if (!value.startsWith('/')) return 'invalid';
  }
  try { pathname = decodeURIComponent(pathname); } catch { return 'invalid'; }
  if (pathname.toLowerCase().startsWith('/dramacharacter/')) return 'built_in';
  return value.startsWith('https://') ? 'https' : 'invalid';
}

function extract(inputs, start, end) {
  const seen = new Set(), saved = new Map(), generated = [], allSavedImageKeys = new Set(), recordings = new Set();
  const counts = {
    inputRows: 0, duplicateRows: 0, rowsWithoutUid: 0, invalidTimestampRows: 0, rowsInWindow: 0,
    excludedTonyOrAdminRows: 0, invalidPayloadRows: 0, codeDisagreementRows: 0,
    candidateSavedRows: 0, candidateGeneratedRows: 0, excludedUnsuccessfulRows: 0,
    excludedNotStudioRows: 0, excludedMockedRows: 0, excludedBuiltInRows: 0,
    excludedDataUrlRows: 0, excludedMissingImageRows: 0, excludedInvalidImageRows: 0,
    excludedMissingUsernameRows: 0, excludedMissingCharacterIdRows: 0,
    invalidSpriteUrlsIgnored: 0, priorSavedVersionsSuperseded: 0, generatedRowsMatchedToSavedPortrait: 0,
  };
  function retainImage(imageUrl) {
    const type = imageType(imageUrl);
    if (type === 'https') return true;
    const counter = { built_in: 'excludedBuiltInRows', data_url: 'excludedDataUrlRows', missing: 'excludedMissingImageRows', invalid: 'excludedInvalidImageRows' }[type];
    counts[counter]++;
    return false;
  }
  for (const input of inputs) for (const row of input.rows) {
    counts.inputRows++;
    if (!row.eventUid) { counts.rowsWithoutUid++; continue; }
    if (seen.has(row.eventUid)) { counts.duplicateRows++; continue; }
    seen.add(row.eventUid);
    const at = Date.parse(row.clientTsUTC);
    if (!Number.isFinite(at)) { counts.invalidTimestampRows++; continue; }
    if (at < start || at > end) continue;
    counts.rowsInWindow++;
    const eventCode = row.eventId?.startsWith('LITE_') ? row.eventId.slice(5) : '';
    if (eventCode && row.functionalCode && eventCode !== row.functionalCode) { counts.codeDisagreementRows++; continue; }
    const code = row.functionalCode || eventCode;
    if (!['PROD_CHARACTER_SAVE', 'SYS_IMAGE_READY'].includes(code)) continue;
    if (row.username === 'Tony' || row.origin === 'admin') { counts.excludedTonyOrAdminRows++; continue; }
    if (!row.username) { counts.excludedMissingUsernameRows++; continue; }
    let payload;
    try { payload = JSON.parse(row.payload || '{}'); if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error(); }
    catch { counts.invalidPayloadRows++; continue; }
    const character = object(payload.character), result = object(payload.result);
    const status = text(row.status || payload.status);
    if (code === 'PROD_CHARACTER_SAVE') {
      counts.candidateSavedRows++;
      if (status !== 'success') { counts.excludedUnsuccessfulRows++; continue; }
    } else {
      counts.candidateGeneratedRows++;
      if (status !== 'received') { counts.excludedUnsuccessfulRows++; continue; }
      const stage = text(object(payload.requestContext).stage || row.stage);
      if (stage !== 'studio') { counts.excludedNotStudioRows++; continue; }
    }
    if ([payload.mocked, payload.mock, result.mock, character.mock].some(value => value === true || value === 'true')) { counts.excludedMockedRows++; continue; }
    const imageUrl = text(code === 'PROD_CHARACTER_SAVE' ? character.imageUrl : result.imageUrl);
    if (!retainImage(imageUrl)) continue;
    let spriteUrl = text(code === 'PROD_CHARACTER_SAVE' ? character.spriteUrl : result.spriteUrl);
    if (spriteUrl && imageType(spriteUrl) !== 'https') { counts.invalidSpriteUrlsIgnored++; spriteUrl = ''; }
    const base = {
      username: row.username, userId: text(row.userId),
      source: code === 'PROD_CHARACTER_SAVE' ? 'saved_character' : 'generated_portrait_without_matching_save',
      sourceEventUid: row.eventUid, sourceCode: code,
      observedAtUTC: new Date(at).toISOString(), observedAtBeijing: beijing(at),
      recordingId: text(row.recordingId), sessionId: text(row.sessionId), sequence: Number(row.sequence) || null,
      imageUrl, spriteUrl: spriteUrl || null, selectedImageUrl: spriteUrl || imageUrl,
      requestId: text(payload.requestId) || null, providerRequestId: text(payload.serverRequestId) || null,
    };
    if (row.recordingId) recordings.add(row.recordingId);
    if (code === 'PROD_CHARACTER_SAVE') {
      const characterId = text(character.id);
      if (!characterId) { counts.excludedMissingCharacterIdRows++; continue; }
      const item = {
        ...base, characterId, characterName: text(character.name),
        characterCreatedAt: text(character.createdAt) || null, characterUpdatedAt: text(character.updatedAt) || null,
      };
      const key = JSON.stringify([row.username, characterId]);
      allSavedImageKeys.add(JSON.stringify([row.username, imageUrl]));
      const previous = saved.get(key);
      if (previous) counts.priorSavedVersionsSuperseded++;
      if (!previous || item.observedAtUTC > previous.observedAtUTC || item.observedAtUTC === previous.observedAtUTC && (item.sequence || 0) > (previous.sequence || 0)) saved.set(key, item);
    } else generated.push({ ...base, characterId: null, characterName: null });
  }
  const savedCharacters = [...saved.values()].sort((a, b) => a.username.localeCompare(b.username) || a.characterId.localeCompare(b.characterId));
  const generatedWithoutSavedRecord = generated.filter(item => {
    if (allSavedImageKeys.has(JSON.stringify([item.username, item.imageUrl]))) { counts.generatedRowsMatchedToSavedPortrait++; return false; }
    return true;
  }).sort((a, b) => a.username.localeCompare(b.username) || a.observedAtUTC.localeCompare(b.observedAtUTC));
  return {
    generatedAtUTC: new Date().toISOString(),
    window: { timeZone: 'Asia/Shanghai', startInclusive: beijing(start), endInclusive: beijing(end) },
    coverage: { inputFiles: inputs.map(input => ({ path: input.path, rows: input.rows.length })), recordingIds: [...recordings], ...counts },
    savedCharacterCount: savedCharacters.length, savedCharacterUserCount: new Set(savedCharacters.map(item => item.username)).size,
    generatedWithoutSavedRecordCount: generatedWithoutSavedRecord.length,
    savedCharacters, generatedWithoutSavedRecord,
    limitations: [
      'These are image references observed in supplied behavior exports, not a complete database inventory. No network requests, image downloads or generation were performed.',
      'Latest successful save within the selected time window is retained per username and character ID. Later unrecorded updates or saves outside the window are not represented.',
      'Generated portraits are listed separately only when no matching username/image URL appears in any valid save event in the selected exports and time window. This does not prove the portrait was never saved.',
      'Generation records must originate from a studio request. Their character names are left unknown instead of extracting generation prompts.',
      'Built-in character URLs, data URLs, mocked results, failed operations, Tony/admin records and invalid image references are excluded and counted.',
      'A saved character URL may refer to an older generation. Event time shows when it was saved; only a matching generation event establishes when generation happened.',
      'Existing sprite URLs are preferred for placement; HTTPS URLs alone do not establish actual image transparency, dimensions, availability or format.',
      'No story prose, generation prompts, student descriptions, passwords or unrelated payload fields are included in this manifest.',
    ],
  };
}

function csvCell(value) {
  let valueText = String(value ?? '');
  if (/^[=+@-]/.test(valueText)) valueText = "'" + valueText;
  return /[",\r\n]/.test(valueText) ? '"' + valueText.replace(/"/g, '""') + '"' : valueText;
}
function manifestCsv(report) {
  const columns = ['source', 'username', 'userId', 'characterId', 'characterName', 'observedAtBeijing', 'observedAtUTC', 'imageUrl', 'spriteUrl', 'selectedImageUrl', 'sourceEventUid', 'sourceCode', 'recordingId', 'requestId', 'providerRequestId'];
  return '\uFEFF' + [columns, ...[...report.savedCharacters, ...report.generatedWithoutSavedRecord].map(item => columns.map(column => item[column]))].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
function main(args) {
  const options = {}, files = [];
  for (let i = 0; i < args.length; i++) {
    if (['--start', '--end', '--out'].includes(args[i])) { const name = args[i]; if (!args[i + 1]) throw new Error('Missing value for ' + name); options[name.slice(2)] = args[++i]; }
    else if (args[i].startsWith('--')) throw new Error('Unknown option ' + args[i]);
    else files.push(path.resolve(args[i]));
  }
  if (!options.start || !options.end || !options.out || !files.length) throw new Error('Usage: node scripts/extract-activity-characters.cjs --start 2026-10-24T10:00:00+08:00 --end 2026-10-24T12:00:00+08:00 --out outputs/activity FILE.csv [FILE2.csv ...]');
  const start = parseTime(options.start, '--start'), end = parseTime(options.end, '--end');
  if (end < start) throw new Error('--end must be at or after --start.');
  const out = path.resolve(options.out), outputs = ['character-manifest.json', 'character-manifest.csv'].map(name => path.join(out, name));
  if (outputs.some(output => files.includes(output))) throw new Error('Output must not overwrite an input CSV.');
  const report = extract(files.map(file => ({ path: file, rows: parseCsv(fs.readFileSync(file, 'utf8')) })), start, end);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(outputs[0], JSON.stringify(report, null, 2) + '\n'); fs.writeFileSync(outputs[1], manifestCsv(report));
  console.log(JSON.stringify({ files: outputs, savedCharacters: report.savedCharacterCount, savedCharacterUsers: report.savedCharacterUserCount, generatedWithoutSavedRecord: report.generatedWithoutSavedRecordCount, duplicatesRemoved: report.coverage.duplicateRows }, null, 2));
}
if (require.main === module) { try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; } }
module.exports = { extract, imageType, manifestCsv, main };
