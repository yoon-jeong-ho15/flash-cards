const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHarness } = require('./support.cjs');

const { load } = createHarness();
const packages = path.resolve(__dirname, '../../../packages');
const { sortCards } = load(path.join(packages, 'shared/src/index.ts'));
const { todayRows, todayExamNotice, reconcileSession, startSession } = load(path.join(packages, 'types/src/index.ts'));
const plain = (value) => JSON.parse(JSON.stringify(value));

const DAY = '2026-12-21';
const answeredOn = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  const lastReview = new Date(y, m - 1, d, 12).getTime();
  return { stability: 3, difficulty: 5, due: lastReview, lastReview, reps: 1, lapses: 0 };
};
const picksOf = (bundles, done = []) => ({ day: DAY, bundles: { choice: [], list: [], ...bundles }, done });

test('cards sort by order, then id, with unordered cards last and the input untouched', () => {
  const cards = [{ id: 'd' }, { id: 'b', order: 1 }, { id: 'c', order: 0 }, { id: 'a', order: 1 }, { id: 'A0' }];
  assert.deepEqual(plain(sortCards(cards).map((card) => card.id)), ['c', 'a', 'b', 'A0', 'd']);
  assert.equal(cards[0].id, 'd');
});

test('today rows count what is left, name each quiz and hide empty bundles', () => {
  const cards = [
    { id: 'a', memory: answeredOn(DAY) },
    { id: 'b', memory: answeredOn('2026-12-10') },
    { id: 'c', memory: answeredOn('2026-12-10') },
    { id: 'n' },
  ];
  const [review, weak, fresh] = plain(todayRows(picksOf({ choice: ['a', 'b'], weak: ['c'], new: ['n'] }, ['weak']), cards));
  assert.deepEqual([review.total, review.left, review.done, review.status], [2, 1, false, '2장 중 1장을 풀었어요']);
  assert.deepEqual(review.bundles, [{ kind: 'choice', done: false, label: '4지선다 1장', action: '이어서 하기' }]);
  assert.deepEqual([weak.done, weak.status, weak.bundles[0].label, weak.bundles[0].action], [true, '1장을 모두 풀었어요', '4지선다 1장', '다시 하기']);
  assert.deepEqual([fresh.status, fresh.bundles[0].action], ['아직 시작하지 않았어요', '시작']);
});

test('empty today rows say why', () => {
  const statuses = (picks, cards) => plain(todayRows(picks, cards).map((row) => row.status));
  assert.deepEqual(statuses(picksOf({}), []), ['퀴즈를 풀면 복습 일정이 생겨요', '오늘 복습할 약점 카드가 없어요', '모든 카드를 한 번씩 풀었어요']);
  const sprint = { ...picksOf({}), rule: { newCards: 0, sprintExam: '2026-12-25' } };
  const [review, , fresh] = statuses(sprint, [{ id: 'a', memory: answeredOn(DAY) }]);
  assert.deepEqual([review, fresh], ['오늘 복습할 카드가 없어요', '시험 전까지는 복습에 집중해요']);
});

test('the exam notice counts due cards left out of the picks', () => {
  const cards = [{ id: 'a', memory: answeredOn('2026-12-10') }, { id: 'b', memory: answeredOn('2026-12-10') }, { id: 'n' }];
  const notice = todayExamNotice({}, picksOf({ choice: ['a'], new: ['n'] }), cards);
  assert.equal(notice.backlog, 1);
  assert.equal(notice.askSlow, false);
});

test('a study session keeps its identity while all its cards exist', () => {
  const cards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const session = { ...startSession(cards), index: 1 };
  assert.equal(reconcileSession(session, [...cards]), session);
  const moved = reconcileSession(session, cards.slice(1));
  assert.deepEqual([moved.index, moved.ids[moved.index]], [0, 'b']);
});
