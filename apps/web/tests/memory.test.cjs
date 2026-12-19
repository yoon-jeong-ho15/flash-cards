const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  PROGRESS_FIELDS,
  LEGACY_MEMORY_EPOCH,
  effectiveMemory,
  gradeOf,
  memoryFromLegacy,
  memoryFromStored,
  recallProbability,
  reviewMemory,
  sameProgress,
  recallLevel,
  recallOf,
  recallTone,
  recallTally,
  canStudyNotRememberedOnly,
  setMatchesRecall,
  recallLevelOfAverage,
  recallSummary,
  claimFirstAnswer,
  familiarityFromLegacy,
  upgradeStoredCard,
  listQuizAnswer,
  progressWriteFields,
} = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));

const DAY = 86400000;
const T = Date.UTC(2027, 0, 10);

test('grades follow the table', () => {
  assert.equal(gradeOf({ kind: 'choice', correct: true }), 'good');
  assert.equal(gradeOf({ kind: 'choice', correct: false }), 'again');
  assert.equal(gradeOf({ kind: 'list', hits: 3, total: 3 }), 'good');
  assert.equal(gradeOf({ kind: 'list', hits: 2, total: 4 }), 'hard');
  assert.equal(gradeOf({ kind: 'list', hits: 1, total: 4 }), 'again');
  assert.equal(gradeOf({ kind: 'list', hits: 0, total: 0 }), 'again');
});
test('a new card gets memory on its first answer', () => {
  const m = reviewMemory(undefined, 'good', T);
  assert.equal(m.reps, 1); assert.equal(m.lapses, 0); assert.equal(m.lastReview, T);
  assert.ok(m.stability > 0 && m.difficulty >= 1 && m.difficulty <= 10 && m.due > T);
  assert.ok(Number.isInteger(m.due));
});
test('good after the due date grows stability, the same day barely does', () => {
  const m = reviewMemory(undefined, 'good', T);
  const late = reviewMemory(m, 'good', m.due);
  const same = reviewMemory(m, 'good', T + 60000);
  assert.ok(late.stability > m.stability * 1.5);
  assert.ok(same.stability < late.stability);
});
test('again shrinks stability and counts a lapse', () => {
  const m = reviewMemory(reviewMemory(undefined, 'good', T), 'good', T + 5 * DAY);
  const a = reviewMemory(m, 'again', m.due);
  assert.ok(a.stability < m.stability); assert.equal(a.lapses, m.lapses + 1);
});
test('recall falls over time and is about 0.9 at due', () => {
  const m = reviewMemory(undefined, 'good', T);
  assert.equal(recallProbability(undefined, T), undefined);
  assert.ok(recallProbability(m, T) > 0.99);
  const atDue = recallProbability(m, m.due);
  assert.ok(atDue > 0.85 && atDue < 0.95);
  assert.ok(recallProbability(m, m.due + 30 * DAY) < atDue);
});
test('legacy scores seed memory by band', () => {
  const at = T - 2 * DAY;
  assert.equal(memoryFromLegacy({ familiarity: 80, familiarityAt: at }).stability, 21);
  assert.equal(memoryFromLegacy({ familiarity: 75, familiarityAt: at }).stability, 21);
  assert.equal(memoryFromLegacy({ familiarity: 74, familiarityAt: at }).stability, 7);
  assert.equal(memoryFromLegacy({ familiarity: 40, familiarityAt: at }).stability, 7);
  assert.equal(memoryFromLegacy({ familiarity: 39, familiarityAt: at }).stability, 1);
  assert.deepEqual(memoryFromLegacy({ familiarity: 0, familiarityAt: at }),
    { stability: 1, difficulty: 5, due: at + DAY, lastReview: at, reps: 1, lapses: 0 });
  assert.equal(memoryFromLegacy({}), undefined);
});
test('legacy cards without familiarityAt use the fixed epoch', () => {
  const a = memoryFromLegacy({ familiarity: 50 });
  assert.equal(a.lastReview, LEGACY_MEMORY_EPOCH);
  assert.deepEqual(memoryFromLegacy({ familiarity: 50 }), a);
});
test('effectiveMemory prefers stored memory', () => {
  const m = reviewMemory(undefined, 'good', T);
  assert.equal(effectiveMemory({ memory: m, familiarity: 10, familiarityAt: 1 }), m);
  assert.equal(effectiveMemory({ familiarity: 80, familiarityAt: T }).stability, 21);
});
test('memoryFromStored drops invalid data', () => {
  const m = reviewMemory(undefined, 'good', T);
  assert.deepEqual(memoryFromStored(m), m);
  assert.equal(memoryFromStored(undefined), undefined);
  assert.equal(memoryFromStored({ ...m, stability: 0 }), undefined);
  assert.equal(memoryFromStored({ ...m, difficulty: 11 }), undefined);
  assert.equal(memoryFromStored({ ...m, reps: -1 }), undefined);
  assert.equal(memoryFromStored({ ...m, due: 1.5 }), undefined);
  const { lapses, ...missing } = m; assert.equal(memoryFromStored(missing), undefined);
});
test('memory is a progress field', () => {
  const m = reviewMemory(undefined, 'good', T);
  assert.ok(PROGRESS_FIELDS.includes('memory'));
  assert.equal(sameProgress({ id: 'c', memory: m }, { id: 'c', memory: { ...m } }), true);
  assert.equal(sameProgress({ id: 'c', memory: m }, { id: 'c', memory: { ...m, reps: 2 } }), false);
});

const fresh = (stabilityDays, ageDays) => ({ memory: { stability: stabilityDays, difficulty: 5, due: T, lastReview: T - ageDays * DAY, reps: 1, lapses: 0 } });
test('levels split at 90% and 75%', () => {
  assert.equal(recallLevel({}, T), 'new');
  assert.equal(recallLevel(fresh(10, 0), T), 'remembered');
  const r = (c) => recallOf(c, T);
  const fading = fresh(1, 3), forgetting = fresh(1, 30);
  assert.ok(r(fading) < 0.9 && r(fading) >= 0.75); assert.equal(recallLevel(fading, T), 'fading');
  assert.ok(r(forgetting) < 0.75); assert.equal(recallLevel(forgetting, T), 'forgetting');
  assert.equal(recallTone('new'), 'neutral'); assert.equal(recallTone('fading'), 'yellow');
});
test('a legacy-only card shows recall, not new', () => {
  assert.notEqual(recallLevel({ familiarity: 80, familiarityAt: T - DAY }, T), 'new');
});
test('tally leaves new cards out of the average', () => {
  const t = recallTally([fresh(10, 0), {}, {}], T);
  assert.equal(t.total, 3); assert.equal(t.newCount, 2); assert.equal(t.remembered, 1);
  assert.ok(t.average > 99);
  assert.equal(recallTally([{}], T).average, undefined);
});
test('not-remembered-only needs both kinds', () => {
  assert.equal(canStudyNotRememberedOnly([fresh(10, 0), {}], T), true);
  assert.equal(canStudyNotRememberedOnly([{}, {}], T), false);
  assert.equal(canStudyNotRememberedOnly([fresh(10, 0)], T), false);
});
test('set filter matches by level and never an empty set', () => {
  assert.equal(setMatchesRecall([], 'remembered', T), false);
  assert.equal(setMatchesRecall([fresh(10, 0)], 'remembered', T), true);
  assert.equal(setMatchesRecall([{}], 'remembered', T), false);
});

test('familiarityFromLegacy reads stored progress and maps the old learned flag', () => {
  assert.deepEqual(familiarityFromLegacy({ learned: true }), { familiarity: 75 });
  assert.deepEqual(familiarityFromLegacy({ learned: false }), {});
  assert.deepEqual(familiarityFromLegacy({ familiarity: null, learned: false }), {});
  assert.deepEqual(familiarityFromLegacy({ familiarity: 30, familiarityAt: 5, learned: true }), { familiarity: 30, familiarityAt: 5 });
  assert.deepEqual(familiarityFromLegacy({ familiarity: 130 }), {});
});

test('listQuizAnswer counts correct picks against the answer count', () => {
  const q = { cardId: 'c', choices: [{ text: 'a', correct: true }, { text: 'b', correct: true }, { text: 'x', correct: false }] };
  assert.deepEqual(listQuizAnswer(q, [0, 2]), { kind: 'list', hits: 1, total: 2 });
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

test('recallLevelOfAverage and recallSummary describe a set tally', () => {
  assert.equal(recallLevelOfAverage(undefined), 'new');
  assert.equal(recallLevelOfAverage(95), 'remembered');
  assert.equal(recallLevelOfAverage(89.9), 'fading');
  assert.equal(recallLevelOfAverage(60), 'forgetting');
  const base = { total: 3, remembered: 0 };
  assert.equal(recallSummary({ ...base, newCount: 0, average: 82.6 }), '기억 확률 83%');
  assert.equal(recallSummary({ ...base, newCount: 2, average: 82.6 }), '기억 확률 83% · 새 카드 2장');
  assert.equal(recallSummary({ ...base, newCount: 3, average: undefined }), '새 카드 3장');
  assert.equal(recallSummary({ total: 0, remembered: 0, newCount: 0, average: undefined }), '');
});

test('progressWriteFields sends the memory alone, a legacy score without the memory, and clears all on reset', () => {
  const remove = () => 'REMOVE';
  const m = { stability: 1, difficulty: 5, due: 2, lastReview: 1, reps: 1, lapses: 0 };
  const fields = (card) => progressWriteFields(card, remove);
  assert.deepEqual(fields({ memory: m, familiarity: 40, familiarityAt: 7 }), { memory: m });
  assert.deepEqual(fields({ familiarity: 40 }), { familiarity: 40, familiarityAt: 'REMOVE', learned: 'REMOVE' });
  assert.deepEqual(fields({}), { memory: 'REMOVE', familiarity: 'REMOVE', familiarityAt: 'REMOVE', learned: 'REMOVE' });
});

test('upgradeStoredCard keeps a valid memory, drops a malformed one for the legacy score, and removes the learned flag', () => {
  const memory = { stability: 3, difficulty: 5, due: 2, lastReview: 1, reps: 1, lapses: 0 };
  assert.deepEqual(upgradeStoredCard({ id: 'a', termRichText: 't', memory, familiarity: 40, learned: true }),
    { id: 'a', termRichText: 't', familiarity: 40, memory });
  assert.deepEqual(upgradeStoredCard({ id: 'a', memory: { stability: 0 }, learned: true }), { id: 'a', familiarity: 75 });
  assert.deepEqual(upgradeStoredCard({ id: 'a', learned: false }), { id: 'a' });
});
