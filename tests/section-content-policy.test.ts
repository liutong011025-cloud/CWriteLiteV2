import test from 'node:test';
import assert from 'node:assert/strict';
import { draftBasics, mentionsCanvasElement } from '../lib/section-gate';

test('each part must contain more than ten words and avoid obvious gibberish',()=>{
  assert.match(draftBasics('Fox sees a key and walks along the little river'),/11 words/);
  assert.equal(draftBasics('Fox sees a golden key and walks along the little river today.'),'');
  assert.notEqual(draftBasics('asdf asdf qwerty qwerty zxcv zxcv asdf asdf qwerty qwerty zxcv'), '');
});
test('canvas matching recognises whole elements without accepting partial words',()=>{
  const elements=[{id:'a',label:'Golden key'},{id:'b',label:'Fox'}];
  assert.equal(mentionsCanvasElement('The fox notices a key.',elements),true);
  assert.equal(mentionsCanvasElement('The golden bird sings.',elements),false);
  assert.equal(mentionsCanvasElement('The key is hidden.',elements),true);
  assert.equal(mentionsCanvasElement('A monkey sits quietly.',[{id:'x',label:'key'}]),false);
});
