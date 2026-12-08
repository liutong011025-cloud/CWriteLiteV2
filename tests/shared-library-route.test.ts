import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { NextResponse } from 'next/server';

function setup(loggedIn = true) {
  const people = [
    { id: 'me', username: 'me', role: 'student' },
    { id: 'a', username: 'Alice', role: 'student' },
    { id: 'b', username: 'Bob', role: 'student' },
    { id: 't', username: 'Teacher', role: 'teacher' },
  ];
  const stories = [
    { id: '1', userId:'a', title:'Public story', content:'hello', status:'published', canvas:{writingType:'story'}, updatedAt:new Date('2026-01-01') },
    { id: '2', userId:'a', title:'Private draft', content:'secret', status:'draft', canvas:{}, updatedAt:new Date('2026-01-02') },
    { id: '3', userId:'b', title:'Public drama', content:'script', status:'published', canvas:{writingType:'drama', private:'do not disclose'}, updatedAt:new Date('2026-01-03') },
    { id: '4', userId:'t', title:'Teacher work', content:'teacher', status:'published', canvas:{}, updatedAt:new Date('2026-01-04') },
    { id: '5', userId:'me', title:'Own work', content:'mine', status:'published', canvas:{}, updatedAt:new Date('2026-01-05') },
  ];
  let reads = 0;
  const db = { user:{ findMany:async (q:any)=>{
    reads++; assert.equal(q.where.role,'student'); assert.equal(q.where.id.not,'me'); assert.equal(q.where.stories.some.status,'published');
    return people.filter(p=>p.id!=='me'&&p.role==='student'&&stories.some(s=>s.userId===p.id&&s.status==='published')).map(({username})=>({username})).slice(q.skip,q.skip+q.take);
  }}, story:{ findMany:async (q:any)=>{
    reads++; assert.equal(q.where.status,'published'); assert.equal(q.where.user.is.role,'student'); assert.equal(q.where.user.is.id.not,'me');
    return stories.filter(s=>{const p=people.find(x=>x.id===s.userId)!;return s.status==='published'&&p.role==='student'&&p.id!=='me'&&(!q.where.user.is.username||q.where.user.is.username===p.username)}).map(s=>({...s,user:{username:people.find(p=>p.id===s.userId)!.username}})).slice(q.skip,q.skip+q.take);
  }}};
  const deps:Record<string,unknown>={'next/server':{NextResponse},'@/lib/session':{currentUser:async()=>loggedIn?{id:'me',username:'me',role:'student'}:null},'@/lib/prisma':{prisma:db},'@/lib/database-error':{databaseUnavailable:()=>false}};
  const src=readFileSync('app/api/shared-library/route.ts','utf8');
  const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const module={exports:{} as any};new Function('require','module','exports',js)((name:string)=>deps[name],module,module.exports);
  return { get:(query='')=>module.exports.GET(new Request('https://test.invalid/api/shared-library'+query)), reads:()=>reads };
}

test('requires sign in without querying data',async()=>{const t=setup(false);assert.equal((await t.get()).status,401);assert.equal(t.reads(),0)});
test('student picker excludes own account, teachers and unpublished-only authors',async()=>{const t=setup();const response=await t.get('?view=students');assert.equal(response.headers.get('cache-control'),'private, no-store');assert.deepEqual(await response.json(),{students:[{username:'Alice'},{username:'Bob'}],nextOffset:null})});
test('only published peer works are returned and canvas/private data never leaves API',async()=>{const t=setup();const data=await (await t.get('?view=works')).json();assert.deepEqual(data.works.map((w:any)=>w.title),['Public story','Public drama']);assert.equal(data.works[1].workType,'drama');assert.equal('canvas' in data.works[1],false);assert.equal('userId' in data.works[1],false);assert.equal(data.works[1].author,'Bob')});
test('student filter and invalid offsets or views are handled',async()=>{const t=setup();const data=await (await t.get('?view=works&student=Bob')).json();assert.deepEqual(data.works.map((w:any)=>w.title),['Public drama']);assert.equal((await t.get('?view=works&student=Teacher')).status,200);assert.equal((await t.get('?offset=-1')).status,400);assert.equal((await t.get('?view=invalid')).status,400)});
