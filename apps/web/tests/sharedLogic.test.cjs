const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHarness } = require('./support.cjs');

const { load } = createHarness();
const packages = path.resolve(__dirname, '../../../packages');
const { cardMatches, folderToneKeys, folderTones, setMatches, sortCards, textMatches, titleMatches } = load(path.join(packages, 'shared/src/index.ts'));
const { RECALL_FILTER_OPTIONS, todayFolders, reconcileSession, startSession } = load(path.join(packages, 'types/src/index.ts'));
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
const blocksOf = (picks, cards, extra) => plain(todayFolders(picks, [group(cards, extra)], NOW))[0]?.blocks ?? [];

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
    { kind: 'list', done: true, label: '항목 모두 고르기 1장', action: '다시 하기' },
  ]);
  assert.equal(review.more, undefined);
  assert.deepEqual([fresh.title, fresh.status, fresh.bundles[0].action], ['오늘의 새 카드', '아직 시작하지 않았어요', '시작']);
});

test('the new-card block tells when the new cards run out', () => {
  const cards = Array.from({ length: 120 }, (_, i) => ({ id: `n${i}` }));
  const today = cards.slice(0, 20).map((card) => card.id);
  const note = (extra, bundles = { new: today }) => blocksOf(picksOf(bundles), cards, extra)[0].note;
  assert.equal(note({}), '새 카드는 12월 26일쯤 끝나요');
  assert.equal(note({ newPerDay: 10 }), '새 카드는 12월 31일쯤 끝나요');
  assert.equal(note({}, { new: today, 'more-new': cards.slice(20, 40).map((card) => card.id) }), '새 카드는 12월 25일쯤 끝나요');
  assert.equal(note({}, { new: cards.map((card) => card.id) }), '새 카드는 오늘 끝나요');
});

test('a study session keeps its identity while all its cards exist', () => {
  const cards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const session = { ...startSession(cards), index: 1 };
  assert.equal(reconcileSession(session, [...cards]), session);
  const moved = reconcileSession(session, cards.slice(1));
  assert.deepEqual([moved.index, moved.ids[moved.index]], [0, 'b']);
});

test('folder tones keep a chosen color and give the other folders colors nobody uses yet', () => {
  const folder = (id, createdAt, color) => ({ id, title: id, createdAt, color });
  const tones = folderTones([folder('c', 3), folder('a', 1), folder('b', 2, 'blue'), folder('d', 4, 'gone')]);
  assert.equal(tones.get('b'), 'blue');
  // An unknown color counts as not chosen.
  assert.equal(new Set(tones.values()).size, 4);
  assert.ok([...tones.values()].every((tone) => folderToneKeys.includes(tone)));
});

test('folder tones do not depend on the list order and stay when a folder is added', () => {
  const folders = [1, 2, 3].map((n) => ({ id: `f${n}`, title: '', createdAt: n }));
  const before = [...folderTones(folders)].sort();
  assert.deepEqual([...folderTones([...folders].reverse())].sort(), before);
  const after = folderTones([{ id: 'new', title: '', createdAt: 9 }, ...folders]);
  for (const [id, tone] of before) assert.equal(after.get(id), tone);
});

test('folder tones repeat only after every automatic color is used', () => {
  const tones = [...folderTones(Array.from({ length: 9 }, (_, n) => ({ id: `f${n}`, title: '', createdAt: n }))).values()];
  assert.equal(new Set(tones.slice(0, 7)).size, 7);
  // Slate is the neutral color of cards outside every folder.
  assert.ok(!tones.includes('slate'));
});

const searchCard = (setId, term, definition) => ({ setId, termRichText: `<p>${term}</p>`, definitionRichText: `<p>${definition}</p>` });

test('search ignores case and outer spaces, and a blank query matches everything', () => {
  assert.equal(textMatches('Public Administration', '  ADMIN '), true);
  assert.equal(textMatches('Public Administration', 'budget'), false);
  assert.equal(textMatches('', '  '), true);
  assert.equal(cardMatches(searchCard('s', '', ''), ' '), true);
});

test('card search reads the visible text of both sides as one line', () => {
  const card = searchCard('s', '<b>행정</b>학', 'A &amp; B');
  assert.equal(cardMatches(card, '행정학 a & b'), true);
  assert.equal(cardMatches(card, '<b>'), false);
});

test('folders and sets match on title or description', () => {
  assert.equal(titleMatches({ title: '행정학', description: 'Final exam' }, 'final'), true);
  assert.equal(titleMatches({ title: '행정학' }, 'undefined'), false);
});

test('a set matches on its own cards but not on the cards of another set', () => {
  const cards = [searchCard('s1', 'apple', '사과'), searchCard('s2', 'banana', '바나나')];
  assert.equal(setMatches({ id: 's1', title: '영어' }, cards, 'apple'), true);
  assert.equal(setMatches({ id: 's1', title: '영어' }, cards, 'banana'), false);
  assert.equal(setMatches({ id: 's1', title: '영어' }, [], '영어'), true);
});

test('recall filters run from forgetting to remembered', () => {
  assert.deepEqual(plain(RECALL_FILTER_OPTIONS), [
    ['forgetting', '잊어 가는 중'], ['fading', '흐려지는 중'], ['remembered', '잘 기억함'],
  ]);
});
