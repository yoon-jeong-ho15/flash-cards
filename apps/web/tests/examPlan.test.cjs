const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  addDays,
  dayTime,
  daysBetween,
  examDateError,
  examLine,
  examPlanFromStored,
  isSprint,
} = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));

const DAY = '2027-01-10';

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

test('examPlanFromStored keeps only a valid date', () => {
  assert.deepEqual(examPlanFromStored({ examDate: '2027-04-15', slowNew: true, slowAskAfter: DAY }), { examDate: '2027-04-15' });
  assert.deepEqual(examPlanFromStored({ examDate: '2027-02-30' }), {});
  for (const bad of [null, 'x', 3, []]) assert.deepEqual(examPlanFromStored(bad), {});
});

test('the countdown follows the exam', () => {
  const none = '시험일을 정하면 남은 날을 알려 드려요';
  const line = (examDate, sprinting = false) => examLine({ examDate }, DAY, sprinting);
  assert.equal(line(undefined), none);
  assert.equal(line('2027-01-09'), none);
  assert.equal(line('2027-04-15'), '시험까지 95일');
  assert.equal(line('2027-01-20', true), '시험까지 10일 · 시험일에 잊기 쉬운 카드부터 복습해요');
  assert.equal(line('2027-01-20'), '시험까지 10일 · 내일부터 시험일에 잊기 쉬운 카드부터 복습해요');
  assert.equal(line(DAY), '오늘 시험이에요');
});

// ---- web storage and hook ----
const { createHarness } = require('./support.cjs');
const { hookRenderer } = require('./hookRenderer.cjs');
// Objects made inside the harness's VM have other prototypes; compare their JSON.
const same = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

function planFixture(state = { user: { uid: 'u1' }, cards: [] }) {
  const renderer = hookRenderer();
  const h = createHarness({}, new Map(), {
    react: renderer.react,
    [path.join(createHarness().root, 'store/useFlashcardStore.ts')]: { useFlashcardStore: (selector) => selector(state) },
  });
  const storage = h.load(path.join(h.root, 'services/examPlanStorage.ts'));
  const { useExamPlan } = h.load(path.join(h.root, 'hooks/useExamPlan.ts'));
  return { ...h, ...storage, state, render: () => renderer.render(() => useExamPlan()) };
}

test('exam plans are stored per account', () => {
  const h = planFixture();
  assert.equal(h.examPlanStorageKey('u1'), 'flashcards_exam_plan_v1:user:u1');
  assert.equal(h.examPlanStorageKey(), 'flashcards_exam_plan_v1:guest');
  assert.equal(h.saveExamPlan('u1', { examDate: '2027-04-15' }), true);
  same(h.loadExamPlan('u1'), { examDate: '2027-04-15' });
  same(h.loadExamPlan('u2'), {});
  same(h.loadExamPlan(), {});
  h.storage.set(h.examPlanStorageKey('u2'), '{');
  same(h.loadExamPlan('u2'), {});
});

test('saveExamPlan reports a failed write', () => {
  const h = planFixture();
  let calls = 0;
  h.onExamPlanChange(() => { calls++; });
  h.localStorage.setItem = () => { throw new Error('write disabled'); };
  assert.equal(h.saveExamPlan('u1', { examDate: '2027-04-15' }), false);
  assert.equal(calls, 0);
  assert.equal(h.render().update({ examDate: '2027-04-15' }), false);
  same(h.render().plan, {});
});

test('useExamPlan updates and removes the date, dropping fields of older versions', () => {
  const h = planFixture();
  h.storage.set(h.examPlanStorageKey('u1'), '{"slowNew":true}');
  same(h.render().plan, {});
  assert.equal(h.render().update({ examDate: '2027-04-15' }), true);
  same(h.render().plan, { examDate: '2027-04-15' });
  h.render().update({ examDate: undefined });
  same(h.render().plan, {});
  assert.equal(h.storage.get(h.examPlanStorageKey('u1')), '{}');
});

test('useExamPlan follows the signed-in account', () => {
  const h = planFixture();
  h.render().update({ examDate: '2027-04-15' });
  h.state.user = { uid: 'u2' };
  same(h.render().plan, {});
});

test('saving an exam date leaves every card as it was', () => {
  const cards = [{ id: 'a', memory: { stability: 5 } }];
  const h = planFixture({ user: null, cards });
  const before = JSON.stringify(cards);
  h.render().update({ examDate: '2027-04-15' });
  assert.equal(h.state.cards, cards);
  assert.equal(JSON.stringify(cards), before);
  assert.deepEqual([...h.storage.keys()], ['flashcards_exam_plan_v1:guest']);
});
