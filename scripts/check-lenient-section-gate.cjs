const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const originalLoad = Module._load;
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, file);
let user = { id: 'test-owner' }, story, events = [], response, aiCalls = 0, changed = false;
Module._load = function (request, parent, isMain) {
  if (request === '@/lib/session') return { currentUser: async () => user };
  if (request === '@/lib/local-preview') return { localPreviewEnabled: () => false };
  if (request === '@/lib/prisma') return { prisma: {
    story: { findFirst: async () => story, findUnique: async () => changed ? { ...story, sections: ['Revised while checking.', ...story.sections.slice(1)] } : story },
    researchEvent: { findMany: async () => events.filter(e => e.type === 'section_gate_passed'), findFirst: async () => null, create: async ({ data }) => { events.push(data); return data; } }
  }};
  if (request === '@/lib/deepseek') return { chat: async ({ messages }) => {
    aiCalls++;
    const context = JSON.parse(messages[1].content);
    assert.equal(context.text, story.sections[context.section]);
    assert.match(messages[0].content, /NO minimum word or sentence count/);
    assert.match(messages[0].content, /stage ONLY as optional coaching/);
    assert.match(messages[0].content, /Do not ask what the problem or choice is again/);
    return JSON.stringify(response);
  }};
  if (request.startsWith('@/')) request = path.join(root, request.slice(2));
  return originalLoad.call(this, request, parent, isMain);
};
const { draftBasics, gateHash, approvedSections, reviewChecks } = require('../lib/section-gate.ts');
const { sectionSignature, planQuestion } = require('../lib/story-plan.ts');
const route = require('../app/api/section-gate/route.ts');
function setup(text, section = 0) {
  story = { id: 'test-story', title: 'The little bear', sections: ['A little bear and his mother lived near a forest.', 'The bear was hungry and wanted some grapes.', '', '', ''], characterSnapshots: [{ id: 'bear', name: 'Little bear' }], canvas: { nodes: [{ id: 'bear-node', type: 'character', characterId: 'bear', label: 'Little bear' }], edges: [] } };
  story.sections[section] = text;
  events = Array.from({ length: section }, (_, i) => ({ type: 'section_gate_passed', payload: { section: i, hash: createHash('sha256').update('2:' + sectionSignature(story, i)).digest('hex') } }));
  response = { blockingIssue: 'none', quote: '', message: 'This is understandable.', question: 'If you want, what might Mum say?' };
  changed = false;
}
async function check(section = 0) {
  const res = await route.POST(new Request('http://localhost/api/section-gate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ storyId: story.id, section }) }));
  return { status: res.status, body: await res.json() };
}
async function main() {
  const screenshot = "They are so hungry.The little bear wants to look for the wild grapes to it.But he dosen't know wild grapes.Suddenly, a idear appeared.He can ask his mother to help him.";
  for (const text of [screenshot, 'He asks Mum.', 'Yes.', '他想请妈妈帮忙。', 'Mum can help 他找葡萄.', 'No! No! No! No! No! No! No! No!']) {
    setup(text, 2);
    assert.equal(draftBasics(text), '');
    const result = await check(2);
    assert.equal(result.status, 200);
    assert.equal(result.body.pass, true);
    assert.equal(result.body.signature, sectionSignature(story, 2));
    assert.equal(events.at(-1).type, 'section_gate_passed');
    assert.deepEqual(approvedSections(story, events), [true, true, true, false, false]);
    assert.doesNotMatch(planQuestion(story, 2), /What important choice/);
  }
  for (const text of ['', '!!! 123 ___', 'aaaaaaaaaaaa']) {
    setup(text); const calls = aiCalls;
    assert.equal((await check()).body.pass, false);
    assert.equal(aiCalls, calls);
    assert.equal(events.filter(e => e.type === 'section_gate_passed').length, 0);
  }
  setup('asdf qwer zxcv'); response = { blockingIssue: 'unintelligible', quote: 'asdf qwer zxcv', message: 'Could you explain these words?', question: 'What do you mean here?' };
  assert.equal((await check()).body.pass, false);
  setup('Buy discounted car insurance today.'); response = { blockingIssue: 'unrelated', quote: story.sections[0], message: 'How does this connect to the bear?', question: '' };
  assert.equal((await check()).body.pass, false);
  setup('He asks Mum.'); response = { blockingIssue: 'unrelated', quote: 'Buy a car', message: 'Unrelated.', question: '' };
  assert.equal((await check()).body.pass, true, 'An invented quote cannot block the learner');
  assert.ok(Object.values(reviewChecks(story, 0, { blockingIssue: 'none', sectionFit: false, progresses: false })).every(Boolean));
  setup('He asks Mum.'); changed = true;
  assert.equal((await check()).status, 409, 'Stale draft cannot receive approval');
  setup('He asks Mum.'); const approved = [{ payload: { section: 0, hash: gateHash(story, 0) } }];
  assert.equal(approvedSections({ ...story, sections: ['He walks home.', '', '', '', ''] }, approved)[0], false);
  user = null; assert.equal((await check()).status, 401);
  console.log('PASS: screenshot, very short and mixed-language writing, optional stage guidance, contextual repetition, nonsense/off-topic clarification, grounded quotes, v2 approvals, draft race and auth. No real student data or paid AI calls.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
