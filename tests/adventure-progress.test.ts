import test from 'node:test';
import assert from 'node:assert/strict';
import { adventureProgress } from '../lib/adventure-progress';

test('accumulates stars independently across completed works',()=>{
  const progress=adventureProgress({a:{scores:[3,4,5,2,1],comment:'First',ratedAt:'2026-01-01'},b:{scores:[5,2,3,4,5],comment:'Second',ratedAt:'2026-01-02'}});
  assert.deepEqual(progress.totals,[8,6,8,6,6]);
  assert.equal(progress.count,2);
  assert.equal(progress.comment,'Second');
});
test('ignores invalid ratings and never invents stars',()=>{
  const progress=adventureProgress({bad:{scores:[5,5,9,5,5],comment:'Bad',ratedAt:'2026-01-01'}});
  assert.deepEqual(progress.totals,[0,0,0,0,0]);
  assert.equal(progress.count,0);
});
