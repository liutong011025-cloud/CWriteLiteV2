#!/usr/bin/env node
'use strict';

// Read-only inputs: exported ProcessEvent CSV files. No API/database access.
const fs = require('node:fs');
const path = require('node:path');
const catalog = require('../lib/process-catalog.json');
const definitions = new Map(catalog.map(item => [item.code, item]));
const extraCategories = {
  NAV_UI_ACTION: 'navigation', SYS_AUTO_SAVE: 'system', SYS_COACH_REQUEST: 'system',
  SYS_IMAGE_READY: 'system', SYS_AI_RESULT: 'system', SYS_VIDEO_RESULT: 'system',
  SYS_GROWTH_RESULT: 'system', SYS_RECORD_DELIVERY: 'system',
  ADM_RECORD_START: 'admin', ADM_RECORD_STOP: 'admin', ADM_RECORD_EXPORT: 'admin',
};
const writingCodes = new Set(['PROD_TEXT_DRAFT', 'PROD_TEXT_EXPAND', 'PROD_TEXT_PASTE', 'REV_TEXT_EDIT', 'REV_AI_TEXT_EDIT']);
const aiRequestCodes = new Set(catalog.filter(item => item.category === 'ai_help_seeking').map(item => item.code));
const aiEvaluationCodes = new Set(['RS_AI_PANEL_INSPECT', 'RS_AI_ACCEPT', 'RS_AI_REJECT', 'RS_AI_DISMISS']);
const completionCodes = new Set(['PROD_CHARACTER_SAVE', 'PROD_WORK_SAVE']);
const failedStatuses = new Set(['failed', 'error', 'rejected', 'cancelled', 'canceled']);
const sourceGroups = ['studentTyped', 'pasteUnknown', 'aiAssisted', 'unknown'];
const rankCategories = ['planning', 'independent_writing', 'revision', 'ai_help_seeking', 'ai_output_evaluation', 'completion', 'farm_social'];

function parseCsv(input) {
  const source = input.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], cell = '', quoted = false, closed = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else cell += c;
    } else if (c === ',') { row.push(cell); cell = ''; closed = false; }
    else if (c === '\r' || c === '\n') {
      if (c === '\r' && source[i + 1] === '\n') i++;
      row.push(cell); if (row.some(value => value !== '')) rows.push(row);
      row = []; cell = ''; closed = false;
    } else if (c === '"' && cell === '' && !closed) quoted = true;
    else {
      if (closed || c === '"') throw new Error('Malformed CSV: unexpected character outside a quoted field.');
      cell += c;
    }
  }
  if (quoted) throw new Error('Malformed CSV: unterminated quoted field.');
  if (row.length || cell !== '' || closed) { row.push(cell); if (row.some(value => value !== '')) rows.push(row); }
  if (!rows.length) return [];
  const headers = rows.shift();
  if (new Set(headers).size !== headers.length) throw new Error('CSV contains duplicate column names.');
  for (const field of ['eventUid', 'username', 'clientTsUTC', 'origin']) {
    if (!headers.includes(field)) throw new Error('CSV is missing required column: ' + field);
  }
  return rows.map((values, index) => {
    if (values.length !== headers.length) throw new Error(`CSV row ${index + 2} has ${values.length} columns; expected ${headers.length}.`);
    return Object.fromEntries(headers.map((header, i) => [header, values[i]]));
  });
}

function parseTime(value, option) {
  // Explicit offsets are accepted; offset-free ISO dates use Asia/Shanghai (+08:00).
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(value || '')) {
    throw new Error(`${option} must be an ISO date and time, for example 2026-10-24T10:00:00+08:00.`);
  }
  const normalized = value.replace(' ', 'T');
  const timestamp = Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/.test(normalized) ? normalized : normalized + '+08:00');
  if (!Number.isFinite(timestamp)) throw new Error('Invalid ' + option + ' timestamp.');
  return timestamp;
}
function beijing(timestamp) { return new Date(timestamp + 8 * 3600000).toISOString().replace('Z', '+08:00'); }
function delta(value) {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}
function fromPayload(row, payload, field) { return row[field] !== undefined && row[field] !== '' ? row[field] : payload[field]; }
function newUser(username) {
  return {
    username, firstObserved: Infinity, lastObserved: -Infinity, allRecordedEvents: 0,
    directStudentEvents: 0, meaningfulOperations: 0,
    meaningfulByCategory: Object.fromEntries(rankCategories.map(category => [category, 0])),
    voluntaryAiRequests: 0, successfulCharacterSaves: 0, successfulWorkSaves: 0,
    completedWorkIds: new Set(), createdWorkIds: new Set(), touchedWorkIds: new Set(),
    writingEditSegments: 0, writingChanges: Object.fromEntries(sourceGroups.map(group => [group, { segments: 0, insertedChars: 0, deletedChars: 0, missingDeltaSegments: 0 }])),
    compulsorySectionAttempts: 0, failedStudentEvents: 0, observedCodes: {}, recordingIds: new Set(),
  };
}
function summarize(inputs, start, end) {
  const seen = new Set(), users = new Map(), recordingIds = new Set(), unknownCodes = new Set();
  const quality = {
    inputRows: 0, duplicateRows: 0, uniqueRows: 0, rowsInWindow: 0, excludedTonyOrAdminRows: 0,
    rowsWithoutUid: 0, rowsWithoutUsername: 0, invalidTimestampRows: 0, invalidPayloadRows: 0,
    codeDisagreementRows: 0, categoryDisagreementRows: 0, studentFailureRows: 0,
    intervalRowsStartingBeforeWindow: 0, intervalRowsExtendingPastCutoff: 0, missingSuccessfulSaveStatus: 0,
  };
  let minimum = Infinity, maximum = -Infinity, minServer = Infinity, maxServer = -Infinity;
  for (const input of inputs) for (const row of input.rows) {
    quality.inputRows++;
    if (!row.eventUid) { quality.rowsWithoutUid++; continue; }
    if (seen.has(row.eventUid)) { quality.duplicateRows++; continue; }
    seen.add(row.eventUid); quality.uniqueRows++;
    const at = Date.parse(row.clientTsUTC), intervalEnd = Date.parse(row.clientEndTsUTC || '');
    if (!Number.isFinite(at)) { quality.invalidTimestampRows++; continue; }
    minimum = Math.min(minimum, at); maximum = Math.max(maximum, at);
    if (at < start && intervalEnd >= start) quality.intervalRowsStartingBeforeWindow++;
    if (at < start || at > end) continue;
    quality.rowsInWindow++;
    if (intervalEnd > end) quality.intervalRowsExtendingPastCutoff++;
    const serverAt = Date.parse(row.serverTsUTC || '');
    if (Number.isFinite(serverAt)) { minServer = Math.min(minServer, serverAt); maxServer = Math.max(maxServer, serverAt); }
    if (row.recordingId) recordingIds.add(row.recordingId);
    const eventCode = row.eventId && row.eventId.startsWith('LITE_') ? row.eventId.slice(5) : '';
    const code = row.functionalCode || eventCode;
    if (eventCode && row.functionalCode && eventCode !== row.functionalCode) { quality.codeDisagreementRows++; continue; }
    const category = definitions.get(code)?.category || extraCategories[code];
    if (!category) unknownCodes.add(code || '(missing)');
    if (category && row.category && category !== row.category) quality.categoryDisagreementRows++;
    if (row.username === 'Tony' || row.origin === 'admin' || category === 'admin') { quality.excludedTonyOrAdminRows++; continue; }
    if (!row.username) { quality.rowsWithoutUsername++; continue; }
    let payload = {};
    if (row.payload) {
      try { const parsed = JSON.parse(row.payload); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) payload = parsed; else quality.invalidPayloadRows++; }
      catch { quality.invalidPayloadRows++; }
    }
    if (!users.has(row.username)) users.set(row.username, newUser(row.username));
    const user = users.get(row.username);
    user.allRecordedEvents++;
    user.firstObserved = Math.min(user.firstObserved, at); user.lastObserved = Math.max(user.lastObserved, at);
    if (row.recordingId) user.recordingIds.add(row.recordingId);
    user.observedCodes[code || '(missing)'] = (user.observedCodes[code || '(missing)'] || 0) + 1;
    if (row.origin !== 'student' || !category || category === 'pause_temporal') continue;
    user.directStudentEvents++;
    const status = String(fromPayload(row, payload, 'status') || '').toLowerCase();
    if (failedStatuses.has(status)) { user.failedStudentEvents++; quality.studentFailureRows++; continue; }
    const workId = row.workId || payload.workId || '';
    if (workId && row.workType !== 'platform') user.touchedWorkIds.add(workId);
    if (code === 'PROD_SECTION_COMMIT') { user.compulsorySectionAttempts++; continue; }
    const compulsory = payload.constraintType === 'required_gate' || row.origin === 'platform_gate';
    let meaningful = ['planning', 'independent_writing', 'revision'].includes(category);
    if (aiRequestCodes.has(code) && !compulsory) { meaningful = true; user.voluntaryAiRequests++; }
    if (aiEvaluationCodes.has(code) && !compulsory) meaningful = true;
    if (completionCodes.has(code)) {
      // Only an explicit success proves completion. Unknown status is retained separately.
      meaningful = status === 'success';
      if (!status) quality.missingSuccessfulSaveStatus++;
      if (status === 'success') {
        if (code === 'PROD_CHARACTER_SAVE') user.successfulCharacterSaves++;
        else { user.successfulWorkSaves++; if (workId) user.completedWorkIds.add(workId); }
      }
    }
    if (code === 'SOC_FEEDBACK_SEND' && status === 'success') meaningful = true;
    if (meaningful && rankCategories.includes(category)) { user.meaningfulOperations++; user.meaningfulByCategory[category]++; }
    if (code === 'PW_WORK_CREATE' && status === 'success' && workId) user.createdWorkIds.add(workId);
    if (writingCodes.has(code)) {
      user.writingEditSegments++;
      const source = fromPayload(row, payload, 'contentSource');
      const group = source === 'paste_unknown' || code === 'PROD_TEXT_PASTE' ? 'pasteUnknown'
        : source === 'ai_generated' || source === 'mixed_ai_student' || code === 'REV_AI_TEXT_EDIT' ? 'aiAssisted'
          : source === 'student_typed' ? 'studentTyped' : 'unknown';
      const changes = user.writingChanges[group]; changes.segments++;
      const inserted = delta(fromPayload(row, payload, 'insertedChars')), deleted = delta(fromPayload(row, payload, 'deletedChars'));
      if (inserted === null || deleted === null) changes.missingDeltaSegments++;
      changes.insertedChars += inserted || 0; changes.deletedChars += deleted || 0;
    }
  }
  const sorted = [...users.values()].sort((a, b) => b.meaningfulOperations - a.meaningfulOperations || a.username.localeCompare(b.username));
  let previousScore = null, rank = null;
  const resultUsers = sorted.map((user, index) => {
    if (user.meaningfulOperations !== previousScore) rank = user.meaningfulOperations ? index + 1 : null;
    previousScore = user.meaningfulOperations;
    return {
      ...user, rank,
      evidenceType: user.directStudentEvents ? 'direct_student_activity' : 'system_or_interval_only',
      firstObserved: beijing(user.firstObserved), lastObserved: beijing(user.lastObserved),
      createdWorkIds: [...user.createdWorkIds], touchedWorkIds: [...user.touchedWorkIds],
      completedWorkIds: [...user.completedWorkIds], recordingIds: [...user.recordingIds],
    };
  });
  return {
    generatedAtUTC: new Date().toISOString(),
    window: { timeZone: 'Asia/Shanghai', startInclusive: beijing(start), endInclusive: beijing(end), startUTC: new Date(start).toISOString(), endUTC: new Date(end).toISOString() },
    observedUserCount: resultUsers.length, usersWithDirectStudentActivity: resultUsers.filter(user => user.directStudentEvents).length,
    usersWithMeaningfulActivity: resultUsers.filter(user => user.meaningfulOperations).length,
    coverage: {
      inputFiles: inputs.map(input => ({ path: input.path, rows: input.rows.length })),
      earliestInputEventUTC: Number.isFinite(minimum) ? new Date(minimum).toISOString() : null,
      latestInputEventUTC: Number.isFinite(maximum) ? new Date(maximum).toISOString() : null,
      earliestReceiptInWindowUTC: Number.isFinite(minServer) ? new Date(minServer).toISOString() : null,
      latestReceiptInWindowUTC: Number.isFinite(maxServer) ? new Date(maxServer).toISOString() : null,
      recordingIds: [...recordingIds], unknownCodes: [...unknownCodes], ...quality,
    },
    methodology: {
      ranking: 'Descending count of meaningful, nonfailed, student-origin actions. Equal scores receive equal competition ranks. Not a quality or motivation score.',
      includedCategories: rankCategories,
      exactAiRequestCodes: [...aiRequestCodes], exactAiEvaluationCodes: [...aiEvaluationCodes],
      exactSuccessfulSaveCodes: [...completionCodes], exactWritingChangeCodes: [...writingCodes],
      specialCases: 'Completion includes only successful character/work saves; farm_social includes only successful feedback sends. AI output display, navigation, pauses, system/admin actions, compulsory section checks, unsuccessful actions, draft deletes, preview/export clicks are excluded from ranking.',
      boundary: 'Events are assigned by start timestamp clientTsUTC, inclusive at both ends. Intervals beginning before the window are not counted; intervals beginning inside but extending past cutoff are flagged. Text deltas cannot be split reliably at cutoff.',
      sources: 'Exact code classification uses lib/process-catalog.json plus explicit extras from lib/process-coding.ts. Exported category labels do not override code classification.',
    },
    limitations: [
      'Only activity received by the server and present in the supplied recording exports is observed. Recording gaps, offline uploads and unavailable telemetry can omit users or actions.',
      'No actual recording start/stop coverage is inferred from first/last event timestamps. Check recording batches separately.',
      'NAV_SESSION is recording_joined, not proof of a new login. First-to-last observed span is not online or active duration.',
      'Actions are aggregated text/drawing segments or semantic events, not keystrokes. Action count is not writing quality, engagement, or student ability.',
      'Inserted/deleted character totals are edit traffic, not final word count. Pasted and AI-assisted text are separated and cannot be claimed as independent authorship.',
      'Successful save events may save the same work repeatedly. Unique completedWorkIds avoids treating repeated saves as different works.',
      'The LuminAI Library exhibition demo deliberately excludes its interactions from process recording.',
      'A user with only system or interval records is included as observed but is not ranked as active without meaningful student actions.',
    ],
    users: resultUsers,
  };
}

function csvCell(value) {
  let text = String(value ?? '');
  // Prevent spreadsheet formula execution in usernames and other text cells.
  if (/^[=+@-]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}
function summaryCsv(report) {
  const columns = ['rank', 'username', 'evidenceType', 'firstObserved', 'lastObserved', 'meaningfulOperations', 'directStudentEvents', 'allRecordedEvents', ...rankCategories.map(category => category + 'Operations'), 'writingEditSegments', 'studentTypedInsertedChars', 'studentTypedDeletedChars', 'pasteInsertedChars', 'aiAssistedInsertedChars', 'unknownSourceInsertedChars', 'voluntaryAiRequests', 'successfulCharacterSaves', 'successfulWorkSaves', 'uniqueCreatedWorks', 'uniqueCompletedWorks', 'uniqueTouchedWorks', 'compulsorySectionAttempts', 'failedStudentEvents'];
  const rows = report.users.map(user => ({
    ...user, ...Object.fromEntries(rankCategories.map(category => [category + 'Operations', user.meaningfulByCategory[category]])),
    studentTypedInsertedChars: user.writingChanges.studentTyped.insertedChars,
    studentTypedDeletedChars: user.writingChanges.studentTyped.deletedChars,
    pasteInsertedChars: user.writingChanges.pasteUnknown.insertedChars,
    aiAssistedInsertedChars: user.writingChanges.aiAssisted.insertedChars,
    unknownSourceInsertedChars: user.writingChanges.unknown.insertedChars,
    uniqueCreatedWorks: user.createdWorkIds.length, uniqueCompletedWorks: user.completedWorkIds.length, uniqueTouchedWorks: user.touchedWorkIds.length,
  }));
  return '\uFEFF' + [columns, ...rows.map(row => columns.map(column => row[column]))].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
function main(args) {
  const options = {}, files = [];
  for (let i = 0; i < args.length; i++) {
    if (['--start', '--end', '--out'].includes(args[i])) { const name = args[i]; if (!args[i + 1]) throw new Error('Missing value for ' + name); options[name.slice(2)] = args[++i]; }
    else if (args[i].startsWith('--')) throw new Error('Unknown option ' + args[i]);
    else files.push(path.resolve(args[i]));
  }
  if (!options.start || !options.end || !options.out || !files.length) throw new Error('Usage: node scripts/summarize-activity.cjs --start 2026-10-24T10:00:00+08:00 --end 2026-10-24T12:00:00+08:00 --out outputs/activity FILE.csv [FILE2.csv ...]');
  const start = parseTime(options.start, '--start'), end = parseTime(options.end, '--end');
  if (end < start) throw new Error('--end must be at or after --start.');
  const out = path.resolve(options.out);
  const destinations = ['activity-summary.json', 'activity-summary.csv'].map(name => path.join(out, name));
  if (destinations.some(destination => files.includes(destination))) throw new Error('Output must not overwrite an input CSV.');
  const report = summarize(files.map(file => ({ path: file, rows: parseCsv(fs.readFileSync(file, 'utf8')) })), start, end);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(destinations[0], JSON.stringify(report, null, 2) + '\n');
  fs.writeFileSync(destinations[1], summaryCsv(report));
  console.log(JSON.stringify({ files: destinations, observedUsers: report.observedUserCount, usersWithMeaningfulActivity: report.usersWithMeaningfulActivity, eventRowsInWindow: report.coverage.rowsInWindow, duplicatesRemoved: report.coverage.duplicateRows, topUsers: report.users.slice(0, 10).map(user => ({ username: user.username, meaningfulOperations: user.meaningfulOperations, rank: user.rank })) }, null, 2));
}
if (require.main === module) { try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; } }
module.exports = { parseCsv, parseTime, summarize, summaryCsv, main };
