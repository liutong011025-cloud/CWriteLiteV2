const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const Module = require('node:module');

// Exercise the real route with mocked identity, storage and AI. No credentials or paid calls.
const root = path.resolve(__dirname, '..');
const originalLoad = Module._load;
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, file);
const currentDraft = "They are so hungry.The little bear wants to look for the wild grapes to it.But he dosen't know wild grapes.Suddenly, a idear appeared.He can ask his mother to help him.";
const liveSections = ['The bear lives near the forest.', 'He feels hungry.', currentDraft, 'Old future paragraph.', 'Old ending.'];
const liveCanvas = { nodes: [{ id: 'mother', type: 'character', label: 'Mother' }], edges: [] };
let story = { id: 'story', title: 'Wild grapes', activeSection: 2, sections: ['A saved older draft.'], characterSnapshots: [], canvas: { nodes: [{ id: 'old', label: 'An older plan' }], edges: [] } };
let calls = [];
let responseText = '';
Module._load = function (request, parent, isMain) {
  if (request === '@/lib/session') return { currentUser: async () => ({ id: 'owner', vocabulary: '' }) };
  if (request === '@/lib/local-preview') return { localPreviewEnabled: () => false };
  if (request === '@/lib/prisma') return { prisma: { story: { findFirst: async () => story } } };
  if (request === '@/lib/process-store') return { processDb: () => ({ researchEvent: { findFirst: async () => null } }) };
  if (request === '@/lib/research-log') return { recordObservation: async () => ({ id: 'event' }) };
  if (request === '@/lib/ai-request-cooldown') return { claimAiRequest: () => true };
  if (request === '@/lib/deepseek') return { chat: async options => { calls.push(options); return responseText; } };
  if (request.startsWith('@/')) request = path.join(root, request.slice(2));
  return originalLoad.call(this, request, parent, isMain);
};
process.env.NODE_ENV = 'test';

async function main() {
  const { POST } = require('../app/api/ai/route.ts');
  const request = async (kind, overrides = {}) => {
    const response = await POST(new Request('http://localhost/api/ai', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind, storyId: 'story', sections: liveSections, section: 2, canvas: liveCanvas, cursorContext: 'He can ask his mother to help him.', ...overrides }),
    }));
    assert.equal(response.status, 200);
    return response.json();
  };

  for (const kind of ['tips', 'coach', 'chat', 'feedback']) {
    responseText = kind === 'tips' ? JSON.stringify({
      focus: 'asking Mother for help', keywords: ['ask for help', 'carefully', 'a full story sentence.'],
      frames: ['He could ask ___ about ___.', 'Mother found the grapes.', 'He went home. ___', '___'],
      question: 'What could he ask Mother about the grapes?',
    }) : 'He already has an idea to ask Mother. What could he ask her about the grapes?';
    const result = await request(kind, { history: [{ role: 'assistant', content: 'You must add a bigger challenge.' }] });
    const call = calls.at(-1), context = JSON.parse(call.messages[1].content), prompt = call.messages[0].content;
    assert.equal(context.currentDraft, currentDraft, `${kind} uses unsaved current writing`);
    assert.equal(context.cursorContext, 'He can ask his mother to help him.');
    assert.deepEqual(context.earlierSections, liveSections.slice(0, 2));
    assert.deepEqual(context.canvas, liveCanvas, `${kind} uses the current canvas`);
    assert.deepEqual(context.sections, kind === 'feedback' ? liveSections : liveSections.slice(0, 3));
    assert.match(prompt, /latest currentDraft and cursorContext first/);
    assert.match(prompt, /currentStage last as an optional planning hint only/);
    assert.match(prompt, /choosing to ask someone for help/);
    assert.match(prompt, /previous assistant suggestions/);
    assert.match(prompt, /spelling, punctuation or grammar mistakes are valid/);
    assert.match(prompt, /never a pass\/fail judgment or additional requirement/);
    if (kind === 'tips') {
      assert.deepEqual(result.keywords, ['ask for help', 'carefully']);
      assert.deepEqual(result.frames, ['He could ask ___ about ___.'], 'Completed prose, appended blanks and empty placeholders are excluded');
    }
  }
  responseText = 'What would you like the bear to notice?';
  await request('coach', { sections: ['Earlier paragraph.', '', ''], cursorContext: '' });
  assert.equal(JSON.parse(calls.at(-1).messages[1].content).currentDraft, '', 'A deliberately cleared live draft never falls back to older saved prose');

  story = { ...story, canvas: { writingType: 'drama', drama: { mode: 'tableau', activeScene: 0, scenes: [{ id: 'scene', actors: [], lines: [], backgroundPrompt: 'A forest' }] } } };
  await request('coach', { canvas: story.canvas });
  assert.match(calls.at(-1).messages[0].content, /create a drama script/);
  assert.ok(!calls.at(-1).messages[0].content.includes('Evidence priority:'), 'Story-only prompt changes do not alter Drama coaching');
  console.log('Passed: four Story support modes prioritize live text and canvas; short EFL and existing decisions are respected in prompts; incomplete-frame filtering; blank-draft handling; Drama prompt preserved. No paid AI calls. Prompt assertions verify instructions, not model output quality.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
