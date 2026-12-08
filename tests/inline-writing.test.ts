import test from 'node:test';
import assert from 'node:assert/strict';
import {applyInlineHint,locateInlineHints,type InlineHint} from '../lib/inline-writing';
const hint=(kind:InlineHint['kind'],anchor='Fox found a key.'):InlineHint=>({id:'one',kind,anchor,question:'What could you change?'});
const text='Fox found a key. He went home.';
test('inline changes preserve the rest of the draft and only apply explicit student text',()=>{
  assert.equal(applyInlineHint(text,hint('add'),'It was shiny.'),'Fox found a key. It was shiny. He went home.');
  assert.equal(applyInlineHint(text,hint('revise'),'Fox discovered a golden key.'),'Fox discovered a golden key. He went home.');
  assert.equal(applyInlineHint(text,hint('language'),'Fox discovered a key.'),'Fox discovered a key. He went home.');
  assert.equal(applyInlineHint(text,hint('delete')),' He went home.');
  assert.equal(applyInlineHint(text,hint('add'),'  '),null);
  assert.equal(applyInlineHint(text,hint('revise'),'  '),null);
});
test('stale, invented, ambiguous and overlapping excerpts cannot change text',()=>{
  assert.equal(applyInlineHint('Fox found a coin.',hint('delete')),null);
  assert.equal(applyInlineHint(text+text,hint('delete')),null);
  assert.deepEqual(locateInlineHints(text,[hint('add','invented')]),[]);
  assert.equal(locateInlineHints(text,[hint('revise'),{...hint('delete','found a key.'),id:'two'}]).length,1);
});
test('end-of-paragraph validation hints allow additions but unanchored AI hints do not',()=>{
  const gate={...hint('add',''),source:'gate' as const};
  assert.equal(applyInlineHint(text,gate,'Fox felt happy.'),text+' Fox felt happy.');
  assert.equal(applyInlineHint('',gate,'Fox felt happy.'),'Fox felt happy.');
  assert.equal(applyInlineHint(text,hint('add',''),'New words'),null);
});
