const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  mergeStudyDays,
  mergeStudyLog,
  recordStudyAnswer,
  sameStudyDays,
  studyDayText,
  studyDaysFromStored,
  studyLevel,
  studyLogFromStored,
  studyMonth,
  studyWeeks,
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

test("the account's days join this device's log, which keeps its id", () => {
  let made = 0;
  const id = () => `d${++made}`;
  const log = { device: 'p', days: { '2026-12-24': { p: [5, 3] } } };
  const shared = { '2026-12-24': { p: [4, 3], w: [2, 2] } };
  assert.deepEqual(mergeStudyLog(log, shared, id), { device: 'p', days: { '2026-12-24': { p: [5, 3], w: [2, 2] } } });
  // Nothing new: the log itself, so callers can skip saving. Without a log none is made.
  assert.equal(mergeStudyLog(log, { '2026-12-24': { p: [4, 3] } }, id), log);
  assert.equal(mergeStudyLog(undefined, {}, id), undefined);
  assert.equal(made, 0);
  assert.deepEqual(mergeStudyLog(undefined, shared, id), { device: 'd1', days: shared });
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

// ---- weeks and the calendar ----

test('weeks start on Sunday and cross the year', () => {
  const days = { '2026-12-26': { p: [9, 9] }, '2026-12-27': { p: [600, 400], w: [12, 12] }, '2027-01-02': { p: [388, 287] }, '2027-01-03': { p: [3, 2] } };
  // 2027-01-03 is a Sunday; last week is 12/27 to 1/2, 699 of 1,000 right.
  assert.deepEqual(studyWeeks(days, '2027-01-03'), { thisWeek: '3장 · 정답률 67%', lastWeek: '1,000장 · 정답률 70%' });
  assert.equal(studyWeeks(days, '2027-01-10').thisWeek, '0장');
});

test('last week shows only when the record reaches into it', () => {
  assert.equal('lastWeek' in studyWeeks({ '2026-12-27': { p: [1, 1] } }, '2026-12-28'), false);
  assert.equal(studyWeeks({ '2026-12-26': { p: [2, 1] } }, '2026-12-28').lastWeek, '2장 · 정답률 50%');
  assert.equal(studyWeeks({ '2026-12-01': { p: [2, 1] } }, '2026-12-28').lastWeek, '0장');
});

test('a day tells no answers from no record', () => {
  const days = { '2026-12-24': { p: [100, 80], w: [10, 7] } };
  assert.equal(studyDayText(days, '2026-12-24'), '12월 24일 · 110장 · 정답률 79%');
  assert.equal(studyDayText(days, '2026-12-25'), '12월 25일 · 푼 카드가 없어요');
  assert.equal(studyDayText(days, '2026-12-03'), '12월 3일 · 기록이 없어요');
});

test('levels change at 1, 30, 80 and 150', () => {
  assert.deepEqual([0, 1, 29, 30, 79, 80, 149, 150].map(studyLevel), [0, 1, 1, 2, 2, 3, 3, 4]);
});

test('the calendar runs from the first record to this month', () => {
  const days = { '2026-11-30': { p: [30, 1] }, '2026-12-24': { p: [1, 1] } };
  const month = studyMonth(days, '2026-12', '2026-12-27');
  assert.equal(month.title, '2026년 12월');
  assert.equal(month.previous, '2026-11');
  assert.equal('next' in month, false);
  assert.ok(month.weeks.every(week => week.length === 7));
  assert.deepEqual(month.weeks[0].slice(0, 3).map(cell => cell && cell.date), [null, null, 1]); // 12/1 is a Tuesday
  const cells = month.weeks.flat().filter(Boolean);
  assert.equal(cells.length, 31);
  assert.deepEqual(cells[23], { day: '2026-12-24', date: 24, level: 1, isToday: false, isFuture: false, isFaint: false, label: '12월 24일 · 1장 · 정답률 100%' });
  assert.deepEqual(cells.filter(cell => cell.isToday).map(cell => cell.date), [27]);
  // 12/27 is today; a studied day, a day without answers and today are plain, a coming day is faint and off.
  assert.deepEqual([24, 25, 27, 28].map(date => [cells[date - 1].isFuture, cells[date - 1].isFaint]),
    [[false, false], [false, false], [false, false], [true, true]]);
  const first = studyMonth(days, '2026-11', '2026-12-27');
  assert.deepEqual(['previous' in first, first.next], [false, '2026-12']);
  // Days before the first record are faint, but not off.
  assert.deepEqual(first.weeks.flat().filter(Boolean).slice(28).map(cell => [cell.date, cell.isFaint, cell.isFuture]), [[29, true, false], [30, false, false]]);
  assert.equal(studyMonth(days, '2027-01', '2027-01-03').previous, '2026-12');
});

test('a record that starts after today never moves the calendar ahead', () => {
  const month = studyMonth({ '2027-01-01': { p: [1, 1] } }, '2026-12', '2026-12-31');
  assert.deepEqual(['previous' in month, 'next' in month], [false, false]);
  assert.deepEqual(studyWeeks({ '2027-01-01': { p: [1, 1] } }, '2026-12-31'), { thisWeek: '0장' });
});
