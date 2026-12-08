import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';import {NextResponse} from 'next/server';import * as maps from '../lib/teacher-maps';import {teacherMapPlan,teacherMapPrompt} from '../lib/teacher-map-prompt';
function setup(role:string|null, fail=false){let profile:any={original:'preserved'},calls=0,claims=new Map<string,string>();const user={findUniqueOrThrow:async()=>({profile}),update:async({data}:any)=>{profile=data.profile}};const tx={$queryRaw:async()=>[],user};const deps:Record<string,any>={'next/server':{NextResponse},'node:crypto':require('node:crypto'),'@/lib/session':{currentUser:async()=>role?{id:'t1',role}:null},'@/lib/prisma':{prisma:{user,$transaction:async(fn:any)=>fn(tx)}},'@/lib/process-store':{sameOrigin:()=>true},'@/lib/asset-generation':{claimAsset:async(id:string)=>claims.has(id)?{claimed:false,imageUrl:claims.get(id)}:(claims.set(id,''),{claimed:true,imageUrl:''}),finishAsset:async(id:string,url:string)=>claims.set(id,url),failAsset:async()=>{}},'@/lib/fal-images':{getFalKey:()=> 'fake-test-key',generateFalImage:async(options:{imageUrls?:string[]})=>{assert.equal(options.imageUrls,undefined);calls++;if(fail)throw Error('provider timeout');return{imageUrl:'https://example.fal.media/map.webp'}}},'@/lib/sprite':{hostedPicture:()=>true},'@/lib/teacher-map-image':{validateTeacherMapImage:async()=>{}},'@/lib/local-preview':{localPreviewEnabled:()=>false},'@/lib/teacher-maps':maps,'@/lib/teacher-map-prompt':{teacherMapPlan,teacherMapPrompt},'@/lib/teacher-map-markers':{locateTeacherMapMarkers:async(_url:string,topics:any[])=>topics.map((_,i)=>({x:61+i*12,y:43}))}};const source=readFileSync('app/api/teacher-maps/route.ts','utf8'),js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,mod={exports:{} as any};new Function('require','module','exports',js)((n:string)=>deps[n],mod,mod.exports);return{get:()=>mod.exports.GET(),post:(body:any)=>mod.exports.POST(new Request('http://localhost/api/teacher-maps',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})),profile:()=>profile,calls:()=>calls}}
test('student cannot access map drafts or trigger image generation',async()=>{const s=setup('student');assert.equal((await s.get()).status,403);assert.equal((await s.post({action:'generate',id:'map'})).status,403);assert.equal(s.calls(),0)});
test('saved drafts preserve unrelated profile data and reuse generation for grammar-only edits',async()=>{const t=setup('teacher');let input={id:'map',name:'Ocean',topics:[{id:'topic',name:'Coral',grammar:'Past tense',x:20,y:30}],updatedAt:''};let r=await t.post({action:'save',map:input});assert.equal(r.status,200);let saved=(await r.json()).map;assert.equal(t.profile().original,'preserved');r=await t.post({action:'generate',id:'map'});assert.equal(r.status,200);saved=(await r.json()).map;assert.equal(t.calls(),1);saved.topics[0].grammar='Future tense';saved.topics[0].x=80;r=await t.post({action:'save',map:saved});saved=(await r.json()).map;r=await t.post({action:'generate',id:'map'});assert.equal(r.status,200);assert.equal((await r.json()).reused,true);assert.equal(t.calls(),1);saved.topics[0].name='Ocean reef';r=await t.post({action:'save',map:saved});assert.equal(r.status,200);r=await t.post({action:'generate',id:'map'});assert.equal(r.status,200);assert.equal(t.calls(),2)});

test('uncertain provider failure does not issue duplicate paid calls on retry',async()=>{const t=setup('teacher',true);const map={id:'map',name:'Ocean',topics:[{id:'topic',name:'Coral',grammar:'Past tense',x:20,y:30}],updatedAt:''};assert.equal((await t.post({action:'save',map})).status,200);assert.equal((await t.post({action:'generate',id:'map'})).status,503);assert.equal((await t.post({action:'generate',id:'map'})).status,202);assert.equal(t.calls(),1)});

test('the original map style supports added topics and preserves older draft artwork until regeneration', () => {
  const names = ['Ocean & Coral', 'Space & Alien Planets', 'Rainforest & Animal Homes', 'Polar Ice', 'Rivers & Wetlands', 'Winter & Snowmen', 'Earth Museum'];
  const topics = names.map((name,index) => ({id:`topic-${index}`,name,grammar:'Past tense',x:50,y:50}));
  const builtIn = teacherMapPrompt(topics);
  assert.match(builtIn, /exactly 8 clearly distinct/);
  assert.match(builtIn, /warm hand-painted storybook illustration/);
  assert.match(builtIn, /turquoise bay with visible coral, shells and lighthouse/);
  const expanded = [...topics,{id:'topic-8',name:'Desert Caves',grammar:'Adjectives',x:50,y:50}];
  assert.match(teacherMapPrompt(expanded), /exactly 9 clearly distinct[\s\S]*7\. "Earth Museum"[\s\S]*8\. "Desert Caves"/);
  const olderSpec = JSON.stringify({version:3,topics:names});
  const draft = {id:'map',name:'Adventures',topics,imageUrl:'https://example.fal.media/map.webp',imageFingerprint:'old',imageVisualSpec:olderSpec,updatedAt:''};
  assert.equal(maps.mapArtworkMatches(draft),true);
  assert.equal(maps.mapArtworkMatches({...draft,topics:expanded}),false);
  assert.notEqual(maps.mapVisualInput(draft),olderSpec);
});

test('draft saves without an image and generation requires completed saved topics', async () => {
  const t=setup('teacher');
  let draft={id:'map',name:'Adventures',topicsPerUnlock:2,topics:[{id:'a',name:'Coral',grammar:'Past tense',x:20,y:30},{id:'b',name:'',grammar:'',x:50,y:50}],updatedAt:''};
  let response=await t.post({action:'save',map:draft});
  assert.equal(response.status,200);
  draft=(await response.json()).map;
  assert.equal(draft.topicsPerUnlock,2);
  assert.equal((await t.post({action:'generate',id:'map'})).status,400);
  assert.equal(t.calls(),0);
  draft.topics[1]={...draft.topics[1],name:'Moon',grammar:'Questions'};
  draft.topics.reverse();
  response=await t.post({action:'save',map:draft});
  draft=(await response.json()).map;
  response=await t.post({action:'generate',id:'map',updatedAt:draft.updatedAt});
  assert.equal(response.status,200);
  const {map}=await response.json();
  assert.deepEqual(map.topics.map((topic:any)=>[topic.name,topic.x,topic.y]),[['Moon',61,43],['Coral',73,43]]);
});
