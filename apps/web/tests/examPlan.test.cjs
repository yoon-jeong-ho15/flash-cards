const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  addDays,
  dayTime,
  daysBetween,
  examDateError,
  examNotice,
  examPlanFromStored,
  isSprint,
} = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));

const DAY = '2027-01-10';
const notice = (extra) => examNotice({ plan: {}, day: DAY, newLeft: 0, newToday: 0, backlog: 0, ...extra });

test('days are counted on the calendar', () => {
  assert.equal(daysBetween('2027-01-10', '2027-04-15'), 95);
  assert.equal(daysBetween('2027-03-13', '2027-03-15'), 2); // US daylight saving starts in between
  assert.equal(daysBetween('2027-01-10', '2027-01-09'), -1);
  assert.equal(addDays('2027-02-27', 2), '2027-03-01');
  assert.equal(dayTime('2027-01-10', 9), new Date(2027, 0, 10, 9).getTime());
});

test('the sprint covers the exam day and the 14 days before it', () => {
  const sprint = (day) => isSprint({ examDate: '2027-01-30' }, day);
  assert.deepEqual(['2027-01-15', '2027-01-16', '2027-01-30', '2027-01-31'].map(sprint), [false, true, true, false]);
  assert.equal(isSprint({}, DAY), false);
});

test('examDateError', () => {
  assert.equal(examDateError('2027-02-30', DAY), '없는 날짜예요. 다시 확인해 주세요.');
  assert.equal(examDateError('', DAY), '없는 날짜예요. 다시 확인해 주세요.');
  assert.equal(examDateError('2027-01-09', DAY), '오늘이나 이후 날짜를 입력해 주세요.');
  assert.equal(examDateError(DAY, DAY), null);
});

test('examPlanFromStored keeps only valid fields', () => {
  assert.deepEqual(examPlanFromStored({ examDate: '2027-02-30', slowNew: true, slowAskAfter: 3 }), { slowNew: true });
  for (const bad of [null, 'x', 3, []]) assert.deepEqual(examPlanFromStored(bad), {});
});

test('the notice line follows the exam', () => {
  const none = '시험일을 정하면 계획을 세워 드려요';
  const plan = { examDate: '2027-04-15' };
  assert.equal(notice().line, none);
  assert.equal(notice({ plan: { examDate: '2027-01-09' } }).line, none);
  assert.equal(notice({ plan }).line, '시험까지 95일');
  assert.equal(notice({ plan, newLeft: 120, newToday: 20 }).line, '시험까지 95일 · 새 카드는 1월 15일쯤 끝나요');
  assert.equal(notice({ plan: { ...plan, slowNew: true }, newLeft: 120, newToday: 20 }).line, '시험까지 95일 · 새 카드는 1월 20일쯤 끝나요');
  // Jan 11-15 are the 5 normal days left after today: 100 of the other 130 cards fit.
  assert.equal(notice({ plan: { examDate: '2027-01-30' }, newLeft: 150, newToday: 20 }).line, '시험까지 20일 · 이 속도면 새 카드 30장이 남아요');
  const soon = { examDate: '2027-01-20' };
  assert.equal(notice({ plan: soon, rule: { newCards: 0, sprintExam: '2027-01-20' } }).line, '시험까지 10일 · 시험일에 잊기 쉬운 카드부터 복습해요');
  assert.equal(notice({ plan: soon, rule: { newCards: 20 } }).line, '시험까지 10일 · 내일부터 시험일에 잊기 쉬운 카드부터 복습해요');
  assert.equal(notice({ plan: { examDate: DAY } }).line, '오늘 시험이에요');
});

test('asks to slow down only above 150 waiting reviews with new cards left', () => {
  const ask = (extra) => notice({ newLeft: 60, newToday: 20, backlog: 151, ...extra }).askSlow;
  assert.equal(ask(), true); // no exam date needed
  assert.equal(ask({ backlog: 150 }), false);
  assert.equal(ask({ newLeft: 20 }), false);
  assert.equal(ask({ plan: { slowNew: true } }), false);
  assert.equal(ask({ plan: { slowAskAfter: '2027-01-11' } }), false);
  assert.equal(ask({ plan: { slowAskAfter: DAY } }), true);
  assert.equal(ask({ plan: { examDate: '2027-01-20' } }), false);
});

test('the note tells when the new-card count changes', () => {
  assert.equal(notice({ plan: { slowNew: true }, rule: { newCards: 20 } }).note, '내일부터 새 카드를 10장씩 풀어요');
  assert.equal(notice({ plan: { slowNew: true }, rule: { newCards: 10 } }).note, undefined);
  assert.equal(notice({ rule: { newCards: 20, resumed: true } }).note, '새 카드를 다시 20장씩 풀어요');
  assert.equal(notice({ plan: { examDate: '2027-01-20', slowNew: true }, rule: { newCards: 20 } }).note, undefined);
});
