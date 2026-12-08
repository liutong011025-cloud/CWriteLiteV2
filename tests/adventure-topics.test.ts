import test from 'node:test';
import assert from 'node:assert/strict';
import { ADVENTURE_TOPICS, advanceAdventure, canOpenTopic, unlockedIndex } from '../lib/adventure-topics';

test('there are seven distinct topics and only the first opens initially', () => {
  assert.equal(new Set(ADVENTURE_TOPICS.map(t => t.id)).size, 7);
  assert.equal(new Set(ADVENTURE_TOPICS.map(t => t.background)).size, 7);
  assert.equal(canOpenTopic('ocean', undefined), true);
  assert.equal(canOpenTopic('space', undefined), false);
  assert.equal(canOpenTopic('unknown', 6), false);
});
test('completing the current topic unlocks exactly the next, with no skipping or repeated credit', () => {
  assert.equal(advanceAdventure(0, 'ocean'), 1);
  assert.equal(advanceAdventure(1, 'ocean'), 1);
  assert.equal(advanceAdventure(1, 'rainforest'), 1);
  assert.equal(advanceAdventure(1, 'space'), 2);
  assert.equal(advanceAdventure(6, 'museum'), 6);
});
test('invalid progress values cannot unlock the whole map', () => {
  assert.equal(unlockedIndex(undefined), 0);
  assert.equal(unlockedIndex('6'), 0);
  assert.equal(unlockedIndex(-2), 0);
  assert.equal(unlockedIndex(60), 6);
});
