const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  applyFamiliarity,
  averageFamiliarity,
  claimFirstAnswer,
  familiarityFromLegacy,
  familiarityLevel,
  listQuizEvent,
  sameProgress,
} = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));

test('choice quiz: +20% toward 80, never past 80 when the card lists items', () => {
  assert.equal(applyFamiliarity(undefined, { kind: 'choice', correct: true }, true), 16); // 0.20 * (80 - 0)
  assert.equal(applyFamiliarity(70, { kind: 'choice', correct: true }, true), 72);
  assert.equal(applyFamiliarity(79, { kind: 'choice', correct: true }, true), 80); // min +1, capped
  assert.equal(applyFamiliarity(80, { kind: 'choice', correct: true }, true), 80);
  assert.equal(applyFamiliarity(85, { kind: 'choice', correct: true }, true), 85); // above cap: unchanged, not lowered
  let s; for (let i = 0; i < 200; i++) s = applyFamiliarity(s, { kind: 'choice', correct: true }, true);
  assert.equal(s, 80);
});
test('choice quiz reaches 100 on cards without list items', () => {
  assert.equal(applyFamiliarity(99, { kind: 'choice', correct: true }, false), 100);
  let s; for (let i = 0; i < 200; i++) s = applyFamiliarity(s, { kind: 'choice', correct: true }, false);
  assert.equal(s, 100);
});
test('list quiz: +35% toward 100; partial misses cost less', () => {
  assert.equal(applyFamiliarity(80, { kind: 'list', hits: 4, total: 4 }, true), 87);
  assert.equal(applyFamiliarity(99, { kind: 'list', hits: 2, total: 2 }, true), 100);
  assert.equal(applyFamiliarity(50, { kind: 'list', hits: 0, total: 4 }, true), 40);
  assert.equal(applyFamiliarity(50, { kind: 'list', hits: 3, total: 4 }, true), 48);
});
test('wrong answers: -40% on choice, at least -1, floor 0; unrated becomes 0', () => {
  assert.equal(applyFamiliarity(50, { kind: 'choice', correct: false }, true), 30);
  assert.equal(applyFamiliarity(1, { kind: 'choice', correct: false }, true), 0);
  assert.equal(applyFamiliarity(undefined, { kind: 'choice', correct: false }, true), 0);
});
test('levels, average and legacy migration', () => {
  assert.deepEqual([undefined, 0, 39, 40, 74, 75, 100].map(familiarityLevel),
    ['unrated', 'unfamiliar', 'unfamiliar', 'learning', 'learning', 'familiar', 'familiar']);
  assert.equal(averageFamiliarity([]), 0);
  assert.equal(averageFamiliarity([{}, { familiarity: 50 }]), 25);
  assert.deepEqual(familiarityFromLegacy({ learned: true }), { familiarity: 75 });
  assert.deepEqual(familiarityFromLegacy({ learned: false }), {});
  assert.deepEqual(familiarityFromLegacy({ familiarity: null, learned: false }), {});
  assert.deepEqual(familiarityFromLegacy({ familiarity: 30, familiarityAt: 5, learned: true }), { familiarity: 30, familiarityAt: 5 });
  assert.deepEqual(familiarityFromLegacy({ familiarity: 130 }), {});
});
test('listQuizEvent counts correct picks against the answer count', () => {
  const q = { cardId: 'c', choices: [{ text: 'a', correct: true }, { text: 'b', correct: true }, { text: 'x', correct: false }] };
  assert.deepEqual(listQuizEvent(q, [0, 2]), { kind: 'list', hits: 1, total: 2 });
});
test('sameProgress compares score and timestamp only', () => {
  assert.equal(sameProgress({ familiarity: 5, familiarityAt: 1 }, { familiarity: 5, familiarityAt: 1 }), true);
  assert.equal(sameProgress({ familiarity: 5 }, { familiarity: 6 }), false);
  assert.equal(sameProgress({ familiarity: 5, familiarityAt: 1 }, { familiarity: 5, familiarityAt: 2 }), false);
});

test('set level filters: empty sets match none, unrated counts as unfamiliar', () => {
  const { matchesSetLevel, cardMatchesLevel } = require(path.resolve(__dirname, '../src/utils/setFamiliarity.ts'));
  for (const level of ['unfamiliar', 'learning', 'familiar']) assert.equal(matchesSetLevel([], level), false);
  assert.equal(matchesSetLevel([{}, {}], 'unfamiliar'), true);
  assert.equal(matchesSetLevel([{ familiarity: 50 }, { familiarity: 60 }], 'learning'), true);
  assert.equal(matchesSetLevel([{ familiarity: 90 }], 'familiar'), true);
  assert.equal(matchesSetLevel([{ familiarity: 90 }], 'learning'), false);
  assert.equal(cardMatchesLevel(undefined, 'unfamiliar'), true);
  assert.equal(cardMatchesLevel(75, 'familiar'), true);
});

test('claimFirstAnswer scores a card only on its first answer while the quiz screen is open', () => {
  const scored = new Set();
  assert.equal(claimFirstAnswer(scored, 'a'), true);
  assert.equal(claimFirstAnswer(scored, 'b'), true);
  // A retry round or "전체 다시 풀기" asks the same cards again: no more scoring.
  assert.equal(claimFirstAnswer(scored, 'a'), false);
  assert.equal(claimFirstAnswer(scored, 'b'), false);
  // A card first seen after a restart (e.g. added elsewhere mid-visit) still counts once.
  assert.equal(claimFirstAnswer(scored, 'c'), true);
  assert.equal(claimFirstAnswer(scored, 'c'), false);
  // A new visit starts with a new set.
  assert.equal(claimFirstAnswer(new Set(), 'a'), true);
});
