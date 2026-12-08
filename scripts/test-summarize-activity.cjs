'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseCsv, parseTime, summarize, main } = require('./summarize-activity.cjs');

const start = parseTime('2026-10-24T10:00:00', '--start');
const end = parseTime('2026-10-24T11:00:00+08:00', '--end');
assert.equal(new Date(start).toISOString(), '2026-10-24T02:00:00.000Z');
const headers = ['eventUid', 'username', 'clientTsUTC', 'clientEndTsUTC', 'serverTsUTC', 'origin', 'eventId', 'functionalCode', 'category', 'recordingId', 'workId', 'workType', 'payload'];
let nextId = 0;
function event(code, patch = {}, payload = {}) {
  return { eventUid: 'synthetic-' + ++nextId, username: 'alice', clientTsUTC: '2026-10-24T02:15:00Z', clientEndTsUTC: '', serverTsUTC: '2026-10-24T02:16:00Z', origin: 'student', eventId: 'LITE_' + code, functionalCode: code, category: '', recordingId: 'test-recording', workId: 'work-a', workType: 'story', payload: JSON.stringify(payload), ...patch };
}
const writing = event('PROD_TEXT_DRAFT', { clientTsUTC: '2026-10-24T02:00:00Z' }, { beforeText: '', afterText: 'Hello,\n"bear"!', insertedChars: 14, deletedChars: 0, contentSource: 'student_typed' });
const rows = [
  writing,
  event('RS_WRITE_TIPS_REQUEST', {}, { status: 'requested' }),
  event('PROD_WORK_SAVE', {}, { status: 'success' }),
  event('PROD_WORK_SAVE', {}, { status: 'failed' }),
  event('REV_TEXT_EDIT', {}, { insertedChars: 5, deletedChars: 2, contentSource: 'student_typed' }),
  event('PROD_TEXT_PASTE', {}, { insertedChars: 100, deletedChars: 0, contentSource: 'paste_unknown' }),
  event('REV_AI_TEXT_EDIT', {}, { insertedChars: 20, deletedChars: 0, contentSource: 'mixed_ai_student' }),
  event('PROD_CHARACTER_SAVE', {}, { status: 'success' }),
  event('SYS_AUTO_SAVE', { origin: 'system' }),
  event('SYS_COACH_REQUEST', { origin: 'auto_agent' }),
  event('SYS_AI_RESULT', { origin: 'system' }),
  event('NAV_PAGE'),
  event('PAUSE_INPUT_GAP', { clientEndTsUTC: '2026-10-24T02:20:00Z' }),
  event('PROD_SECTION_COMMIT'),
  event('RS_AI_OUTPUT_SHOWN'),
  event('PROD_TEXT_DRAFT', { username: 'Tony' }),
  event('NAV_SESSION', { username: 'bob' }, { action: 'recording_joined' }),
  event('SYS_COACH_REQUEST', { username: 'carol', origin: 'auto_agent' }),
  event('PROD_TEXT_DRAFT', { clientTsUTC: '2026-10-24T01:59:59Z', clientEndTsUTC: '2026-10-24T02:00:10Z' }),
  event('PROD_TEXT_DRAFT', { clientTsUTC: '2026-10-24T03:00:01Z' }),
  event('PROD_TEXT_EXPAND', { clientTsUTC: '2026-10-24T03:00:00Z', clientEndTsUTC: '2026-10-24T03:00:05Z' }, { insertedChars: 2, deletedChars: 0, contentSource: 'student_typed' }),
  event('PROD_TEXT_DRAFT', { category: 'system' }, { insertedChars: 3, deletedChars: 0, contentSource: 'student_typed' }),
  event('MISSING_CODE'),
  event('PROD_TEXT_DRAFT', { eventId: 'LITE_SYS_AUTO_SAVE' }),
];
function encodeCsv(values) { return '\uFEFF' + [headers, ...values.map(row => headers.map(key => row[key] || ''))].map(row => row.map(cell => '"' + String(cell).replace(/"/g, '""') + '"').join(',')).join('\r\n') + '\r\n'; }
const csv = encodeCsv(rows);
const parsed = parseCsv(csv);
assert.equal(parsed.length, rows.length);
assert.equal(JSON.parse(parsed[0].payload).afterText, 'Hello,\n"bear"!');
assert.equal(parseCsv('\uFEFFeventUid,username,clientTsUTC,origin,afterText\r\nx,alice,2026-10-24T02:00:00Z,student,"a\r\nb"')[0].afterText, 'a\r\nb');
assert.throws(() => parseCsv('eventUid,username,clientTsUTC,origin\nx,a,now,"unclosed'), /unterminated/);
const report = summarize([{ path: 'one.csv', rows: parsed }, { path: 'duplicate.csv', rows: parseCsv(encodeCsv([writing])) }], start, end);
assert.equal(report.coverage.duplicateRows, 1);
assert.equal(report.observedUserCount, 3);
assert.equal(report.usersWithMeaningfulActivity, 1);
assert.equal(report.coverage.intervalRowsStartingBeforeWindow, 1);
assert.equal(report.coverage.intervalRowsExtendingPastCutoff, 1);
assert.equal(report.coverage.categoryDisagreementRows, 1);
assert.equal(report.coverage.codeDisagreementRows, 1);
assert.deepEqual(report.coverage.unknownCodes, ['MISSING_CODE']);
const alice = report.users.find(user => user.username === 'alice');
assert.equal(alice.meaningfulOperations, 9);
assert.equal(alice.voluntaryAiRequests, 1);
assert.equal(alice.successfulWorkSaves, 1);
assert.equal(alice.successfulCharacterSaves, 1);
assert.equal(alice.failedStudentEvents, 1);
assert.equal(alice.compulsorySectionAttempts, 1);
assert.equal(alice.writingChanges.studentTyped.insertedChars, 24);
assert.equal(alice.writingChanges.studentTyped.deletedChars, 2);
assert.equal(alice.writingChanges.pasteUnknown.insertedChars, 100);
assert.equal(alice.writingChanges.aiAssisted.insertedChars, 20);
assert.equal(report.users.find(user => user.username === 'bob').rank, null);
assert.equal(report.users.find(user => user.username === 'carol').evidenceType, 'system_or_interval_only');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cwrite-activity-synthetic-'));
const input = path.join(directory, 'input.csv');
fs.writeFileSync(input, csv);
main(['--start', '2026-10-24T10:00:00', '--end', '2026-10-24T11:00:00', '--out', path.join(directory, 'out'), input]);
assert.equal(fs.readFileSync(input, 'utf8'), csv);
assert.equal(JSON.parse(fs.readFileSync(path.join(directory, 'out', 'activity-summary.json'), 'utf8')).users[0].meaningfulOperations, 9);
assert(fs.readFileSync(path.join(directory, 'out', 'activity-summary.csv'), 'utf8').startsWith('\uFEFFrank,username'));
console.log('Synthetic CSV checks passed: BOM, multiline/quoted fields, duplicate UID, exact boundaries, category/code validation, student-only ranking, deltas, and unchanged input.');
