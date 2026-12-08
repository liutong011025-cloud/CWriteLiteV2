'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { parseCsv, parseTime, summarize } = require('./summarize-activity.cjs');
const { imageType } = require('./extract-activity-characters.cjs');
const root = path.resolve(__dirname, '..');
const directory = path.join(root, 'outputs/activity-20261025');
const names = JSON.parse(fs.readFileSync(path.join(root, 'outputs/activity-20261024/wgg-name-map.json'), 'utf8'));
const metadata = JSON.parse(fs.readFileSync(path.join(directory, 'source-workbook-metadata.json'), 'utf8'));
const end = Date.parse(metadata[1].exportCutoffUTC), start = parseTime('2026-10-24T00:00:00+08:00', 'start');
const midpoint = parseTime('2026-10-25T00:00:00+08:00', 'midpoint');
const beijing = at => new Date(at + 8 * 3600000).toISOString().replace('Z', '+08:00');
const inputs = ['batch-previous-wgg.csv', 'batch-current-wgg.csv'].map(name => ({ path: path.join(directory, name), rows: parseCsv(fs.readFileSync(path.join(directory, name), 'utf8')) }));
let excludedNonRosterRows = 0;
for (const input of inputs) input.rows = input.rows.filter(row => { if (Object.hasOwn(names, row.username)) return true; excludedNonRosterRows++; return false; });
const total = summarize(inputs, start, end);
const daily = [summarize(inputs, start, midpoint - 1), summarize(inputs, midpoint, end)];
const unique = new Map();
for (const input of inputs) for (const row of input.rows) { const at = Date.parse(row.clientTsUTC); if (row.eventUid && at >= start && at <= end && !unique.has(row.eventUid)) unique.set(row.eventUid, row); }
const milestones = new Map();
for (const row of unique.values()) {
  const username = row.username;
  if (!milestones.has(username)) milestones.set(username, { sessions: new Set(), savedCharacters: new Set(), savedWorks: new Set(), createdWorks: new Set(), savesMissingId: 0, characterSaveEvents: 0, workSaveEvents: 0 });
  const m = milestones.get(username);
  if (row.sessionId) m.sessions.add(row.sessionId);
  if (row.origin !== 'student') continue;
  let payload = {}; try { payload = JSON.parse(row.payload || '{}'); } catch {}
  if ((row.status || payload.status) !== 'success') continue;
  const code = row.functionalCode || row.eventId.replace(/^LITE_/, '');
  const target = row.targetId || payload.targetId || (code === 'PROD_CHARACTER_SAVE' ? payload.character?.id : row.workId || payload.workId);
  if (code === 'PROD_CHARACTER_SAVE') { m.characterSaveEvents++; if (target) m.savedCharacters.add(target); else m.savesMissingId++; }
  if (code === 'PROD_WORK_SAVE') { m.workSaveEvents++; if (target) m.savedWorks.add(target); else m.savesMissingId++; }
  if (code === 'PW_WORK_CREATE' && target) m.createdWorks.add(target);
}
// Excel limits long payload cells. Supplement only same-UID image records already in the previous export.
const images = JSON.parse(fs.readFileSync(path.join(directory, 'character-manifest.json'), 'utf8'));
const previousImages = JSON.parse(fs.readFileSync(path.join(root, 'outputs/activity-20261024/character-manifest.json'), 'utf8'));
const allSaved = new Map();
const addSaved = (item, origin) => {
  if (!Object.hasOwn(names, item.username) || !unique.has(item.sourceEventUid)) return;
  const key = JSON.stringify([item.username, item.characterId]);
  const previous = allSaved.get(key);
  if (!previous || item.observedAtUTC > previous.observedAtUTC || item.observedAtUTC === previous.observedAtUTC && item.spriteUrl && !previous.spriteUrl) allSaved.set(key, { ...item, evidence: origin });
};
for (const item of images.savedCharacters) addSaved(item, 'current_excel_valid_payload');
for (const item of previousImages.savedCharacters) addSaved(item, 'previous_csv_complete_payload_same_excel_event_uid');
// Recover only JSON string fields before the truncated drawing field, never prompts or story text.
const recovered = [];
for (const row of unique.values()) {
  if (row.functionalCode !== 'PROD_CHARACTER_SAVE' || row.status !== 'success') continue;
  try { JSON.parse(row.payload); continue; } catch {}
  const marker = row.payload.indexOf('"character":{');
  if (marker < 0) continue;
  const characterPrefix = row.payload.slice(marker + '"character":{'.length).split(',"sketch":')[0];
  const field = key => {
    const pattern = new RegExp('(?:^|,)"' + key + '":("(?:[^"\\\\]|\\\\.)*")');
    const match = characterPrefix.match(pattern);
    try { return match ? JSON.parse(match[1]) : ''; } catch { return ''; }
  };
  const id = field('id'), imageUrl = field('imageUrl'), spriteUrl = field('spriteUrl');
  if (!id || id !== row.targetId || imageType(imageUrl) !== 'https') continue;
  const at = Date.parse(row.clientTsUTC);
  const item = { username: row.username, userId: row.userId, source: 'saved_character', sourceEventUid: row.eventUid, sourceCode: row.functionalCode,
    observedAtUTC: new Date(at).toISOString(), observedAtBeijing: beijing(at), recordingId: row.recordingId,
    characterId: id, characterName: field('name'), imageUrl, spriteUrl: imageType(spriteUrl) === 'https' ? spriteUrl : null,
    selectedImageUrl: imageType(spriteUrl) === 'https' ? spriteUrl : imageUrl, requestId: row.requestId || null };
  recovered.push({ username: row.username, sourceEventUid: row.eventUid, characterId: id });
  addSaved(item, 'current_excel_intact_character_fields_before_truncated_sketch');
}
const savedCharacters = [...allSaved.values()];
const validExcelImageUrls = new Set([...images.savedCharacters, ...images.generatedWithoutSavedRecord].map(item => JSON.stringify([item.username, item.imageUrl])));
const candidates = savedCharacters.map(item => ({ ...item, name: names[item.username], portraitAlsoInUntruncatedExcelImageRecord: validExcelImageUrls.has(JSON.stringify([item.username, item.imageUrl])) }));
const users = total.users.map(user => {
  const m = milestones.get(user.username);
  const byDay = daily.map((day, index) => { const d = day.users.find(item => item.username === user.username); return { date: index ? '2026-10-25' : '2026-10-24', observedEvents: d?.allRecordedEvents || 0, meaningfulOperations: d?.meaningfulOperations || 0, writingEditSegments: d?.writingEditSegments || 0, successfulCharacterSaves: d?.successfulCharacterSaves || 0, successfulWorkSaves: d?.successfulWorkSaves || 0 }; });
  return { username: user.username, name: names[user.username], rank: user.rank, meaningfulOperations: user.meaningfulOperations,
    allRecordedEvents: user.allRecordedEvents, directStudentEvents: user.directStudentEvents, writingEditSegments: user.writingEditSegments,
    writingChanges: user.writingChanges, voluntaryAiRequests: user.voluntaryAiRequests,
    distinctSavedCharacters: m.savedCharacters.size, distinctCompletedWorks: m.savedWorks.size, distinctCreatedWorks: m.createdWorks.size,
    successfulCharacterSaveEvents: m.characterSaveEvents, successfulWorkSaveEvents: m.workSaveEvents, savesMissingId: m.savesMissingId,
    observedSessions: m.sessions.size, observedDays: byDay.filter(day => day.observedEvents).length,
    firstObserved: user.firstObserved, lastObserved: user.lastObserved, byDay, meaningfulByCategory: user.meaningfulByCategory,
    imageCandidates: candidates.filter(item => item.username === user.username),
    milestoneLabels: [m.savedCharacters.size ? `保存${m.savedCharacters.size}张角色卡` : null, user.writingEditSegments ? `写作与修改${user.writingEditSegments}段` : null, m.savedWorks.size ? `正式保存${m.savedWorks.size}篇作品` : null].filter(Boolean),
  };
});
const noRecord = Object.entries(names).filter(([username]) => !milestones.has(username)).map(([username, name]) => ({ username, name, status: '本次导出未见记录' }));
const coverage = metadata.map(item => ({ recordingId: item.recordingId, actualStart: beijing(Date.parse(item.startedAtUTC)), actualStop: beijing(Date.parse(item.stoppedAtUTC)), exportCutoff: beijing(Date.parse(item.exportCutoffUTC)), source: item.source, exportedRowsAllUsers: item.exportedEventCount }));
const gapStart = Date.parse(metadata[0].stoppedAtUTC), gapEnd = Date.parse(metadata[1].startedAtUTC);
const report = {
  window: { startInclusive: beijing(start), endInclusive: beijing(end), timeZone: 'Asia/Shanghai', note: '本次按两个完整日期统计，10月24日从00:00开始；此前单日统计从10:00开始。' },
  rosterCount: Object.keys(names).length, observedUsers: users.length, usersWithMeaningfulActivity: users.filter(user => user.meaningfulOperations > 0).length,
  noRecordCount: noRecord.length, eventCount: unique.size, meaningfulOperations: users.reduce((sum, user) => sum + user.meaningfulOperations, 0),
  daySummaries: daily.map((day, index) => ({ date: index ? '2026-10-25' : '2026-10-24', observedUsers: day.observedUserCount, usersWithMeaningfulActivity: day.usersWithMeaningfulActivity,
    eventCount: day.coverage.rowsInWindow, meaningfulOperations: day.users.reduce((sum, user) => sum + user.meaningfulOperations, 0), usernames: day.users.map(user => user.username).sort() })),
  coverage, recordingGaps: gapEnd > gapStart ? [{ start: beijing(gapStart), end: beijing(gapEnd), seconds: (gapEnd - gapStart) / 1000 }] : [],
  quality: { excludedNonRosterRows, duplicateRows: total.coverage.duplicateRows, excelInvalidPayloadRows: total.coverage.invalidPayloadRows,
    recoveredCharacterFieldRecords: recovered.length, recoveredCharacterSources: recovered, savedImageCandidates: candidates.length,
    savedImageUsers: new Set(candidates.map(item => item.username)).size, imagesWithoutSeparateIntactExcelResult: candidates.filter(item => !item.portraitAlsoInUntruncatedExcelImageRecord).map(item => ({ username: item.username, characterId: item.characterId })) },
  noRecord, top10: users.slice(0, 10), users,
  limitations: [
    '本次导出未见记录不等于没有使用。两批录制间存在空档，另可能有离线补传或记录失败。',
    '活动次数只计学生主动操作，排除导航、停顿、系统自动行为、强制段落检查和失败操作。次数不代表学习能力或作品质量。',
    '角色卡和正式保存作品按ID去重；角色卡数量包含学生保存的预设卡，因此不称为原创角色数量。',
    '写作与修改段数包括独立输入、粘贴和AI辅助后的修改。来源在writingChanges中分开，不能直接当作字数或原创数量。',
    '观察会话数按记录器sessionId去重；刷新页面也会产生新会话，不等于登录次数或使用天数。',
    '不计算完成率；没有全体统一任务分母。没有使用学生故事正文、描述或生成提示词制作报告。',
  ],
};
const output = path.join(directory, 'wgg-two-day-report.json');
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
fs.writeFileSync(path.join(directory, 'wgg-two-day-image-candidates.json'), JSON.stringify(candidates, null, 2) + '\n');
const csvCell = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
const headers = ['username', 'name', 'rank', 'meaningfulOperations', 'day24Operations', 'day25Operations', 'allRecordedEvents', 'writingEditSegments', 'distinctSavedCharacters', 'distinctCompletedWorks', 'distinctCreatedWorks', 'observedSessions', 'observedDays', 'firstObserved', 'lastObserved'];
const csvRows = users.map(user => ({ ...user, day24Operations: user.byDay[0].meaningfulOperations, day25Operations: user.byDay[1].meaningfulOperations }));
fs.writeFileSync(path.join(directory, 'wgg-two-day-summary.csv'), '\uFEFF' + [headers, ...csvRows.map(user => headers.map(key => user[key]))].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n');
console.log(JSON.stringify({ output, observedUsers: report.observedUsers, noRecordCount: noRecord.length, eventCount: report.eventCount, daySummaries: report.daySummaries,
  noRecord, top10: report.top10.map(({ username, name, meaningfulOperations, byDay, writingEditSegments, distinctSavedCharacters, distinctCompletedWorks, observedSessions, imageCandidates }) => ({ username, name, meaningfulOperations, byDay, writingEditSegments, distinctSavedCharacters, distinctCompletedWorks, observedSessions, imageCandidates: imageCandidates.length })), quality: report.quality }, null, 2));
