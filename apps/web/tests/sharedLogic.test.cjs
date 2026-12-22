const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHarness } = require('./support.cjs');

const { load } = createHarness();
const packages = path.resolve(__dirname, '../../../packages');
const { sortCards } = load(path.join(packages, 'shared/src/index.ts'));
const { todayFolders, reconcileSession, startSession } = load(path.join(packages, 'types/src/index.ts'));
const plain = (value) => JSON.parse(JSON.stringify(value));

const DAY = '2026-12-21';
const answeredOn = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  const lastReview = new Date(y, m - 1, d, 12).getTime();
  return { stability: 3, difficulty: 5, due: lastReview, lastReview, reps: 1, lapses: 0 };
};
const group = (cards, extra) => ({ key: 'f1', title: '행정학', newPerDay: 20, reviewPerDay: 100, cards, ...extra });
const picksOf = (bundles, done = []) => ({ day: DAY, folders: { f1: { newPerDay: 20, reviewPerDay: 100, bundles, done } } });
const NOW = new Date(2026, 11, 21, 12).getTime();
const blocksOf = (picks, cards, plan = {}, extra) => plain(todayFolders(picks, [group(cards, extra)], plan, NOW))[0]?.blocks ?? [];

test('cards sort by order, then id, with unordered cards last and the input untouched', () => {
  const cards = [{ id: 'd' }, { id: 'b', order: 1 }, { id: 'c', order: 0 }, { id: 'a', order: 1 }, { id: 'A0' }];
  assert.deepEqual(plain(sortCards(cards).map((card) => card.id)), ['c', 'a', 'b', 'A0', 'd']);
  assert.equal(cards[0].id, 'd');
});

test('today blocks count what is left and name each quiz', () => {
  const cards = [
    { id: 'a', memory: answeredOn(DAY) }, { id: 'b', memory: answeredOn('2026-12-10') },
    { id: 'c', memory: answeredOn(DAY) }, { id: 'n' }, { id: 'm' },
  ];
  const [review, fresh] = blocksOf(picksOf({ choice: ['a', 'b'], list: ['c'], new: ['n'] }), cards);
  assert.deepEqual([review.title, review.total, review.left, review.done, review.status], ['오늘의 복습', 3, 1, false, '3장 중 2장을 풀었어요']);
  assert.deepEqual(review.bundles, [
    { kind: 'choice', done: false, label: '4지선다 1장', action: '이어서 하기' },
    { kind: 'list', done: true, label: '리스트 고르기 1장', action: '다시 하기' },
  ]);
  assert.equal(review.more, undefined);
  assert.deepEqual([fresh.title, fresh.status, fresh.bundles[0].action], ['오늘의 새 카드', '아직 시작하지 않았어요', '시작']);
});

test('the new-card block tells when the new cards run out', () => {
  const cards = Array.from({ length: 120 }, (_, i) => ({ id: `n${i}` }));
  const today = cards.slice(0, 20).map((card) => card.id);
  const note = (plan, extra, bundles = { new: today }) => blocksOf(picksOf(bundles), cards, plan, extra)[0].note;
  assert.equal(note({}), '새 카드는 12월 26일쯤 끝나요');
  assert.equal(note({ examDate: '2027-03-27' }, { newPerDay: 10 }), '새 카드는 12월 31일쯤 끝나요');
  // Dec 22 and 23 are left before the exam: 40 of the other 100 cards fit.
  assert.equal(note({ examDate: '2026-12-24' }), '이 속도면 시험 전까지 새 카드 60장이 남아요');
  assert.equal(note({}, {}, { new: today, 'more-new': cards.slice(20, 40).map((card) => card.id) }), '새 카드는 12월 25일쯤 끝나요');
  assert.equal(note({}, {}, { new: cards.map((card) => card.id) }), '새 카드는 오늘 끝나요');
});

test('a study session keeps its identity while all its cards exist', () => {
  const cards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const session = { ...startSession(cards), index: 1 };
  assert.equal(reconcileSession(session, [...cards]), session);
  const moved = reconcileSession(session, cards.slice(1));
  assert.deepEqual([moved.index, moved.ids[moved.index]], [0, 'b']);
});
