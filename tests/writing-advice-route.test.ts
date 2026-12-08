import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {NextResponse} from 'next/server';
import {canvasElements} from '../lib/section-gate';
import {locateInlineHints} from '../lib/inline-writing';

function setup(options:{signedIn?:boolean;ownsStory?:boolean}={}){
  const calls:any[]=[];
  const dependencies:Record<string,unknown>={
    'next/server':{NextResponse},
    '@/lib/session':{currentUser:async()=>options.signedIn===false?null:{id:'owner'}},
    '@/lib/prisma':{prisma:{story:{findFirst:async({where}:any)=>{assert.equal(where.userId,'owner');return options.ownsStory===false?null:{sections:[],canvas:{nodes:[{id:'fox',label:'Fox'}],edges:[]},characterSnapshots:[]};}}}},
    '@/lib/deepseek':{chat:async(input:any)=>{calls.push(input);return JSON.stringify({advice:'What could Fox discover next?',hints:[{kind:'language',anchor:'It was nice.',question:'Could a more precise word replace nice?'},{kind:'delete',anchor:'Invented sentence.',question:'Is this needed?'}]});}},
    '@/lib/local-preview':{localPreviewEnabled:()=>false},
    '@/lib/section-gate':{canvasElements},
    '@/lib/inline-writing':{locateInlineHints},
  };
  const source=readFileSync('app/api/inline-feedback/route.ts','utf8');
  const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const module={exports:{} as {POST:(req:Request)=>Promise<Response>}};
  new Function('require','module','exports',compiled)((name:string)=>{assert.ok(name in dependencies,name);return dependencies[name];},module,module.exports);
  return {calls,post:(text:string)=>module.exports.POST(new Request('http://localhost/api/inline-feedback',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({storyId:'story',section:0,text})}))};
}
test('one model response supplies general advice and only grounded language edits',async()=>{
  const {calls,post}=setup();const res=await post('Fox found a key. It was nice.');const body=await res.json();
  assert.equal(res.status,200);assert.equal(calls.length,1);
  assert.equal(body.advice,'What could Fox discover next?');
  assert.equal(body.hints.length,1);assert.equal(body.hints[0].kind,'language');assert.equal(body.hints[0].anchor,'It was nice.');
});
test('empty writing can request overall advice without inventing inline excerpts',async()=>{
  const {calls,post}=setup();const body=await (await post('')).json();
  assert.equal(calls.length,1);assert.ok(body.advice);assert.deepEqual(body.hints,[]);
});
test('unauthenticated and other students cannot request advice for a story',async()=>{
  for(const [options,status] of [[{signedIn:false},401],[{ownsStory:false},404]] as const){const {calls,post}=setup(options);assert.equal((await post('Fox found a key.')).status,status);assert.equal(calls.length,0);}
});
