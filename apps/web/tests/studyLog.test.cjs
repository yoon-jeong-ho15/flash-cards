const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  mergeStudyDays,
  recordStudyAnswer,
  sameStudyDays,
  studyDaysFromStored,
  studyLogFromStored,
} = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const right = { kind: 'choice', correct: true };
const wrong = { kind: 'choice', correct: false };

test('answers add up per day on this device', () => {
  let made = 0;
  const id = () => `d${++made}`;
  let log = recordStudyAnswer(undefined, right, at(2026, 12, 24, 23, 59), id);
  assert.deepEqual(log, { device: 'd1', days: { '2026-12-24': { d1: [1, 1] } } });
  const before = log;
  log = recordStudyAnswer(log, wrong, at(2026, 12, 24, 23, 59), id);
  log = recordStudyAnswer(log, { kind: 'list', hits: 2, total: 3 }, at(2026, 12, 25, 0, 0), id);
  log = recordStudyAnswer(log, { kind: 'list', hits: 3, total: 3 }, at(2026, 12, 25, 0, 1), id);
  assert.deepEqual(log.days, { '2026-12-24': { d1: [2, 1] }, '2026-12-25': { d1: [2, 1] } });
  assert.equal(made, 1);
  // The given log is left as it was.
  assert.deepEqual(before.days, { '2026-12-24': { d1: [1, 1] } });
});

test('merging keeps the larger count per device, in any order and any number of times', () => {
  const a = { '2026-12-24': { p: [5, 3], w: [2, 2] } };
  const b = { '2026-12-24': { p: [7, 4] }, '2026-12-25': { w: [1, 0] } };
  const c = { '2026-12-24': { p: [7, 5] } };
  const all = { '2026-12-24': { p: [7, 5], w: [2, 2] }, '2026-12-25': { w: [1, 0] } };
  assert.deepEqual(mergeStudyDays(mergeStudyDays(a, b), c), all);
  assert.deepEqual(mergeStudyDays(c, mergeStudyDays(b, a)), all);
  // Nothing new: `kept` itself, so callers can skip saving.
  assert.equal(mergeStudyDays(all, b), all);
  assert.equal(sameStudyDays(all, mergeStudyDays(c, mergeStudyDays(b, a))), true);
  assert.equal(sameStudyDays(all, a), false);
  assert.equal(sameStudyDays(a, all), false);
});

test('only broken entries of a stored log are dropped', () => {
  const good = { '2026-12-24': { p: [5, 3] } };
  const stored = {
    ...good, '2026-02-31': { p: [1, 1] }, today: { p: [1, 1] }, '2026-12-26': null,
    '2026-12-25': { p: [1, 2], q: [-1, 0], r: [1.5, 1], s: [1], t: 'x' },
  };
  assert.deepEqual(studyDaysFromStored(stored), good);
  for (const bad of [null, undefined, 'x', 3, []]) assert.deepEqual(studyDaysFromStored(bad), {});
  assert.deepEqual(studyLogFromStored({ device: 'p', days: stored }), { device: 'p', days: good });
  for (const bad of [null, 'x', { days: good }, { device: '', days: good }]) assert.equal(studyLogFromStored(bad), undefined);
});
