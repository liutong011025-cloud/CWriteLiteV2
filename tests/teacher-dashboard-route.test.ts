import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';import {NextResponse} from 'next/server';import {adventureProgress} from '../lib/adventure-progress';
import * as revisions from '../lib/teacher-revision';
const version='2026-11-25T12:00:00.000Z';
function setup(role:string|null, students:unknown[] = []){
 let reads=0,writes=0,calls=0;
 const saved:any[]=[];
 const story=async()=>{reads++;return {id:'work',status:'published',updatedAt:new Date(version),title:'Story',content:'A bird find a key. It went home.',sections:[],canvas:{},user:{username:'student'}}};
 const deps:Record<string,unknown>={
  'next/server':{NextResponse},'@/lib/session':{currentUser:async()=>role?{id:'t',username:'teacher',role}:null},
  '@/lib/prisma':{prisma:{user:{findMany:async()=>{reads++;return students}},story:{findUnique:story,findFirst:story},workReview:{create:async(input:unknown)=>{writes++;saved.push(input)}}}},
  '@/lib/adventure-progress':{adventureProgress},'@/lib/local-preview':{localPreviewEnabled:()=>false},'@/lib/teacher-revision':revisions,
  '@/lib/deepseek':{chat:async({maxTokens}:{maxTokens:number})=>{calls++;return maxTokens===2600?JSON.stringify({recommendation:'Ask where the key came from.',changes:[{sentenceId:'story:0:0',suggestion:'A bird found a key.',reason:'Past tense.'},{sentenceId:'invented',suggestion:'Do not keep.'}]}):'Helpful idea'}},
 };
 const src=readFileSync('app/api/teacher-dashboard/route.ts','utf8');const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const module={exports:{} as any};new Function('require','module','exports',js)((name:string)=>deps[name],module,module.exports);
 return {get:()=>module.exports.GET(),post:(value:any)=>module.exports.POST(new Request('http://localhost/api/teacher-dashboard',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(value)})),counts:()=>({reads,writes,calls}),saved};
}
test('student and anonymous requests cannot read, review, or call AI',async()=>{for(const role of ['student',null]){const t=setup(role);assert.equal((await t.get()).status,403);assert.equal((await t.post({action:'feedback',storyId:'work',content:'Hello'})).status,403);assert.equal((await t.post({action:'advice',storyId:'work'})).status,403);assert.deepEqual(t.counts(),{reads:0,writes:0,calls:0})}});
test('teacher may submit published work feedback and request advice',async()=>{const t=setup('teacher');assert.equal((await t.get()).status,200);assert.equal((await t.post({action:'feedback',storyId:'work',content:'Well done'})).status,200);assert.equal((await t.post({action:'advice',storyId:'work'})).status,200);assert.deepEqual(t.counts(),{reads:3,writes:1,calls:1})});

test('teacher can read Drama cast and background without sending Story cast snapshots', async () => {
  const cast = [{ id: 'nia', name: 'Nia', imageUrl: '/character.webp' }];
  const scenes = [{ backgroundImageUrl: '/adventure/scene-ocean.webp', actors: [{ characterId: 'nia' }] }];
  const t = setup('teacher', [{ id: 'student', username: 'Student', stories: [
    { id: 'drama', canvas: { writingType: 'drama', drama: { scenes } }, characterSnapshots: cast },
    { id: 'story', canvas: { writingType: 'story' }, characterSnapshots: cast },
  ] }]);
  const response = await t.get();
  assert.equal(response.status, 200);
  const { students } = await response.json();
  const [drama, story] = students[0].stories;
  assert.deepEqual(drama.characterSnapshots, cast);
  assert.deepEqual(drama.canvas.drama.scenes, scenes);
  assert.equal(story.characterSnapshots, undefined);
});

test('AI changes are anchored and only accepted revisions are stored for the exact work version',async()=>{
 const t=setup('teacher');
 assert.equal((await t.post({action:'track',storyId:'work',version:'stale'})).status,409);
 assert.equal(t.counts().calls,0);
 const result=await (await t.post({action:'track',storyId:'work',version})).json();
 assert.equal(result.changes.length,1);
 assert.equal(result.changes[0].original,'A bird find a key.');
 assert.equal((await t.post({action:'feedback',storyId:'work',version:'stale',changes:result.changes})).status,409);
 assert.equal((await t.post({action:'feedback',storyId:'work',version,changes:result.changes})).status,200);
 assert.equal(t.saved[0].data.storyId,'work');
 assert.deepEqual(t.saved[0].data.trackedChanges,result.changes);
 assert.equal(t.saved[0].data.workContent,'A bird find a key. It went home.');
});
