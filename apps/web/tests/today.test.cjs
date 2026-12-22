const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  DEFAULT_DAILY_NEW,
  DEFAULT_DAILY_REVIEW,
  addDays,
  bundlePool,
  drawMore,
  isTodayPicks,
  liveBundleIds,
  localDay,
  markTodayDone,
  parseDailyAmount,
  pickNewCards,
  refreshTodayPicks,
  reviewOrder,
  startTodaySession,
  todayFolders,
  todayGroups,
  todayProgress,
} = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));
const { createHarness } = require('./support.cjs');
const { hookRenderer } = require('./hookRenderer.cjs');

const HOUR = 3600000;
const DAY = 24 * HOUR;
const EXAM = '2027-01-20';
const has = (card) => !card.noList;
const ids = (list) => list.map((c) => c.id);
const RNOW = new Date(2027, 0, 10, 12).getTime();
const TODAY = localDay(RNOW);
/** A card last answered `days` ago: the longer ago, the less likely it is recalled. */
const seen = (id, days, stability = 5, extra = {}) => ({
  id, setId: 's1', termRichText: id, definitionRichText: id,
  memory: { stability, difficulty: 5, due: RNOW - days * DAY + stability * DAY, lastReview: RNOW - days * DAY, reps: 2, lapses: 0 }, ...extra,
});
const fresh = (id, extra = {}) => ({ id, setId: 's1', termRichText: id, definitionRichText: id, ...extra });
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const answer = (cards, picked, at = RNOW) => cards.map((card) =>
  picked.includes(card.id) ? { ...card, memory: { stability: 3, difficulty: 5, due: at + 3 * DAY, lastReview: at, reps: 1, lapses: 0 } } : card);

const sets = [{ id: 's1', folderId: 'f1' }, { id: 's2', folderId: 'f2' }, { id: 's0', folderId: null }];
const folder = (id, dailyNew, dailyReview) => ({ id, title: id, createdAt: 1, dailyNew, dailyReview });
/** One folder f1 holding the cards. */
const one = (cards, dailyNew = 20, dailyReview = 100) => todayGroups([folder('f1', dailyNew, dailyReview)], sets, cards);
const refresh = (saved, groups, now = RNOW, plan) => refreshTodayPicks(saved, groups, has, now, plan);
const reviewIds = (picks, key = 'f1') => [...picks.folders[key].bundles.choice, ...picks.folders[key].bundles.list];
const blocks = (picks, groups, now = RNOW, plan = {}) =>
  Object.fromEntries(todayFolders(picks, groups, plan, now).map((item) => [item.key, Object.fromEntries(item.blocks.map((b) => [b.key, b]))]));

test("bundlePool returns every card of the bundle's sets", () => {
  const cards = [
    { id: '1a', setId: 's1' }, { id: '1b', setId: 's1' }, { id: '1c', setId: 's1' },
    { id: '2a', setId: 's2' }, { id: '2b', setId: 's2' }, { id: '3a', setId: 's3' },
  ];
  assert.deepEqual(ids(bundlePool(cards, ['1b', '2a'])), ['1a', '1b', '1c', '2a', '2b']);
});

test('localDay uses the device time zone', () => {
  assert.equal(localDay(new Date(2026, 0, 2, 23, 59).getTime()), '2026-01-02');
  assert.equal(localDay(new Date(2026, 10, 9, 0, 0).getTime()), '2026-11-09');
});

// ---- folders and their settings ----
test('cards are grouped by folder in the given order, cards outside folders last', () => {
  const cards = [fresh('a'), fresh('b', { setId: 's2' }), fresh('c', { setId: 's0' }), fresh('d', { setId: 'gone' })];
  const groups = todayGroups([folder('f2', 5, 0), folder('empty'), folder('f1')], sets, cards);
  assert.deepEqual(groups.map((g) => [g.key, g.title, g.newPerDay, g.reviewPerDay, ids(g.cards)]), [
    ['f2', 'f2', 5, 0, ['b']],
    ['f1', 'f1', 10, 50, ['a']],
    ['none', '폴더 없음', 10, 50, ['c', 'd']],
  ]);
  assert.deepEqual([DEFAULT_DAILY_NEW, DEFAULT_DAILY_REVIEW], [10, 50]);
  assert.equal(todayGroups([folder('f1', -1, 1.5)], sets, [fresh('a')])[0].reviewPerDay, 50);
});

test('typed amounts are whole numbers from 0 to 500', () => {
  assert.deepEqual([' 20 ', '0', '500', '501', '-1', '1.5', '', 'x'].map(parseDailyAmount), [20, 0, 500, null, null, null, null, null]);
});

test('every folder gets its own amounts', () => {
  const cards = [
    ...many(30, (i) => fresh(`a${i}`)), ...many(30, (i) => seen(`ra${i}`, 9)),
    ...many(30, (i) => fresh(`b${i}`, { setId: 's2' })), ...many(30, (i) => seen(`rb${i}`, 9, 5, { setId: 's2' })),
  ];
  const picks = refresh(undefined, todayGroups([folder('f1', 3, 7), folder('f2', 12, 25)], sets, cards));
  assert.deepEqual(['f1', 'f2'].map((key) => [picks.folders[key].bundles.new.length, reviewIds(picks, key).length]), [[3, 7], [12, 25]]);
  assert.ok(picks.folders.f1.bundles.new.every((id) => id.startsWith('a')));
  assert.ok(reviewIds(picks, 'f2').every((id) => id.startsWith('rb')));
});

// ---- reviews ----
test('reviews come least remembered first and fill the amount with cards that are not due', () => {
  const cards = [seen('strong', 1, 40), seen('due', 9), seen('weakest', 30), seen('soon', 3), fresh('new')];
  assert.deepEqual(ids(reviewOrder(cards, RNOW).map((item) => item.card)), ['weakest', 'due', 'soon', 'strong']);
  assert.deepEqual(reviewIds(refresh(undefined, one(cards, 0, 3))), ['weakest', 'due', 'soon']);
  // 60 due and 60 not due with 100 a day: always 100.
  const mixed = [...many(60, (i) => seen(`d${i}`, 9)), ...many(60, (i) => seen(`n${i}`, 1))];
  const picked = reviewIds(refresh(undefined, one(mixed, 0, 100)));
  assert.equal(picked.length, 100);
  assert.equal(picked.filter((id) => id.startsWith('d')).length, 60);
});

test('fewer known cards than the amount are all reviewed', () => {
  assert.equal(reviewIds(refresh(undefined, one(many(8, (i) => seen(`c${i}`, 2)), 0, 100))).length, 8);
});

test('ties keep the id order and cards answered today are left out', () => {
  const cards = [seen('b', 4), seen('a', 4), seen('today', 1 / 24)];
  assert.deepEqual(reviewIds(refresh(undefined, one(cards))), ['a', 'b']);
});

test('stable cards with list items go to list review', () => {
  const cards = [seen('s21L', 30, 21), seen('s20L', 30, 20.9), seen('s21', 30, 21, { noList: true })];
  const { bundles } = refresh(undefined, one(cards)).folders.f1;
  assert.deepEqual(bundles.list, ['s21L']);
  assert.deepEqual([...bundles.choice].sort(), ['s20L', 's21']);
});

test('old scores are reviewed through their starting memory', () => {
  const cards = [{ id: 'L', setId: 's1', familiarity: 30, familiarityAt: RNOW }, fresh('n')];
  const picks = refresh(undefined, one(cards));
  assert.deepEqual(reviewIds(picks), ['L']);
  // Dated today, but never really answered.
  assert.equal(todayProgress(picks, 'f1', 'choice', cards).left, 1);
});

// ---- new cards ----
test('new cards are random without memory and the same on every device that day', () => {
  const cards = [...many(200, (i) => fresh(`n${i}`)), seen('c', 3), { id: 'legacy', setId: 's1', familiarity: 16 }];
  const picked = pickNewCards(cards, '2027-01-10', 20);
  assert.equal(picked.length, 20);
  assert.ok(picked.every((id) => id.startsWith('n')));
  assert.deepEqual(pickNewCards([...cards].reverse(), '2027-01-10', 20), picked);
  assert.notDeepEqual(pickNewCards(cards, '2027-01-11', 20), picked);
});

test('fewer unseen cards than the setting are all shown, and none hides the block', () => {
  const few = one([...many(3, (i) => fresh(`n${i}`)), seen('c', 3)]);
  assert.equal(blocks(refresh(undefined, few), few).f1.fresh.total, 3);
  const none = one([seen('c', 3)]);
  assert.equal(blocks(refresh(undefined, none), none).f1.fresh, undefined);
});

test('the new-card block goes away once the last unseen card is answered', () => {
  const cards = [fresh('a'), fresh('b')];
  const picks = refresh(undefined, one(cards));
  assert.equal(blocks(picks, one(answer(cards, ['a']))).f1.fresh.left, 1);
  assert.deepEqual(blocks(picks, one(answer(cards, ['a', 'b']))), {});
});

test('a large review backlog never lowers the new cards', () => {
  const cards = [...many(900, (i) => seen(`c${i}`, 40)), ...many(60, (i) => fresh(`n${i}`))];
  const picks = refresh(undefined, one(cards), RNOW, { slowNew: true });
  assert.equal(picks.folders.f1.bundles.new.length, 20);
  const answered = one(answer(cards, picks.folders.f1.bundles.new));
  assert.equal(blocks(picks, answered).f1.fresh.more.label, '20장 더 풀기');
});

// ---- 더 풀기 ----
test('more reviews appear after both review quizzes and can be asked again and again', () => {
  let cards = [...many(70, (i) => seen(`c${String(i).padStart(2, '0')}`, 80 - i)), seen('L', 900, 30), fresh('n')];
  let picks = refresh(undefined, one(cards, 5, 10));
  assert.deepEqual(picks.folders.f1.bundles.list, ['L']);
  cards = answer(cards, picks.folders.f1.bundles.choice);
  assert.equal(blocks(picks, one(cards, 5, 10)).f1.review.more, undefined);
  cards = answer(cards, ['L']);
  // The new cards are not finished, which does not matter.
  assert.deepEqual(blocks(picks, one(cards, 5, 10)).f1.review.more, { kind: 'more-review', label: '20장 더 풀기' });
  const asked = new Set(reviewIds(picks));
  for (const [count, next] of [[20, 20], [20, 20], [20, 1], [1, 0]]) {
    const [group] = one(cards, 5, 10);
    picks = drawMore(picks, group, 'more-review', cards, RNOW);
    const batch = startTodaySession(picks, 'f1', 'more-review', cards).ids;
    assert.equal(batch.length, count);
    assert.ok(batch.every((id) => !asked.has(id)));
    batch.forEach((id) => asked.add(id));
    cards = answer(cards, batch);
    picks = markTodayDone(picks, 'f1', 'more-review', TODAY);
    const { review } = blocks(picks, one(cards, 5, 10)).f1;
    assert.equal(review.more?.label, next ? `${next}장 더 풀기` : undefined);
    assert.deepEqual([review.done, review.total], [true, 10]);
  }
  assert.equal(drawMore(picks, one(cards, 5, 10)[0], 'more-review', cards, RNOW), null);
});

test('an extra batch left halfway resumes, and a second press never skips cards', () => {
  let cards = many(60, (i) => fresh(`n${i}`));
  let picks = refresh(undefined, one(cards, 10));
  cards = answer(cards, picks.folders.f1.bundles.new);
  picks = drawMore(picks, one(cards, 10)[0], 'more-new', cards, RNOW);
  assert.equal(blocks(picks, one(cards, 10)).f1.fresh.more.label, '추가 20장 시작');
  assert.equal(drawMore(picks, one(cards, 10)[0], 'more-new', cards, RNOW), picks);
  const batch = picks.folders.f1.bundles['more-new'];
  cards = answer(cards, batch.slice(0, 5));
  assert.equal(blocks(picks, one(cards, 10)).f1.fresh.more.label, '추가 15장 이어서 하기');
  assert.deepEqual(startTodaySession(picks, 'f1', 'more-new', cards).ids, batch.slice(5));
});

test('nothing is added to the picks of another day', () => {
  const cards = many(60, (i) => seen(`c${i}`, 9));
  const picks = refresh(undefined, one(cards, 0, 5));
  assert.equal(drawMore(picks, one(cards, 0, 5)[0], 'more-review', cards, RNOW + DAY), null);
});

// ---- the day ----
test('the same day keeps its cards and a new day picks again', () => {
  const cards = [...many(30, (i) => seen(`c${i}`, 9)), ...many(30, (i) => fresh(`n${i}`))];
  const picks = refresh(undefined, one(cards, 5, 5));
  const answered = answer(cards, [...picks.folders.f1.bundles.new, ...reviewIds(picks)]);
  assert.equal(refresh(picks, one(answered, 5, 5)), picks);
  const tomorrow = refresh(picks, one(answered, 5, 5), RNOW + DAY);
  assert.equal(tomorrow.day, '2027-01-11');
  assert.deepEqual(tomorrow.folders.f1.done, []);
  assert.ok(tomorrow.folders.f1.bundles.new.every((id) => !picks.folders.f1.bundles.new.includes(id)));
});

test('a changed setting applies at once to blocks not started, and tomorrow to the others', () => {
  const cards = [...many(60, (i) => seen(`c${i}`, 9)), ...many(60, (i) => fresh(`n${i}`))];
  const picks = refresh(undefined, one(cards, 5, 5));
  const started = answer(cards, [picks.folders.f1.bundles.new[0]]);
  const next = refresh(picks, one(started, 30, 40));
  assert.deepEqual(next.folders.f1.bundles.new, picks.folders.f1.bundles.new);
  assert.equal(reviewIds(next).length, 40);
  assert.equal(refresh(next, one(started, 30, 40)), next);
  assert.equal(refresh(next, one(started, 30, 40), RNOW + DAY).folders.f1.bundles.new.length, 30);
});

test('0 cards a day hides a block, and a folder without blocks', () => {
  const cards = [seen('c', 9), fresh('n')];
  const picks = refresh(undefined, one(cards, 20, 100));
  const noNew = refresh(picks, one(cards, 0, 100));
  assert.deepEqual(Object.keys(blocks(noNew, one(cards, 0, 100)).f1), ['review']);
  assert.deepEqual(todayFolders(refresh(noNew, one(cards, 0, 0)), one(cards, 0, 0), {}, RNOW), []);
});

test('a card moved to another folder today stays in the block it was picked for', () => {
  const cards = [seen('a', 9), seen('b', 9, 5, { setId: 's2' })];
  const folders = [folder('f1'), folder('f2'), folder('f3')];
  const picks = refresh(undefined, todayGroups(folders, sets, cards));
  const moved = todayGroups(folders, [{ id: 's1', folderId: 'f3' }, sets[1]], cards);
  const next = refresh(picks, moved);
  assert.deepEqual(reviewIds(next, 'f3'), []);
  assert.deepEqual(liveBundleIds(next, 'f1', 'choice', cards), ['a']);
});

test('a new card whose older answer arrives later is not picked as a review too', () => {
  const cards = [fresh('a'), fresh('b')];
  const picks = refresh(undefined, one(cards));
  const synced = [seen('a', 2), cards[1]];
  assert.deepEqual(reviewIds(refresh(picks, one(synced))), []);
});

test('a new folder is picked the same day and a deleted one is not shown', () => {
  const cards = [seen('a', 9), seen('b', 9, 5, { setId: 's2' })];
  const picks = refresh(undefined, todayGroups([folder('f1')], sets.slice(0, 1), cards.slice(0, 1)));
  const both = todayGroups([folder('f1'), folder('f2')], sets, cards);
  const next = refresh(picks, both);
  assert.deepEqual(reviewIds(next, 'f2'), ['b']);
  assert.equal(next.folders.f1, picks.folders.f1);
  assert.deepEqual(Object.keys(blocks(next, todayGroups([folder('f2')], sets.slice(1), cards.slice(1)))), ['f2']);
});

test('isTodayPicks accepts only picks per folder', () => {
  const picks = refresh(undefined, one([seen('a', 9)]));
  assert.equal(isTodayPicks(JSON.parse(JSON.stringify(picks))), true);
  assert.equal(isTodayPicks({ day: TODAY, bundles: { choice: ['a'], list: [] }, done: [] }), false);
  const bad = (patch) => isTodayPicks({ day: TODAY, folders: { f1: { ...picks.folders.f1, ...patch } } });
  assert.deepEqual([bad({}), bad({ bundles: { weak: [] } }), bad({ bundles: { new: [1] } }), bad({ done: ['weak'] }), bad({ newPerDay: '5' })],
    [true, false, false, false, false]);
  for (const value of [undefined, null, 'x', [], { day: TODAY, folders: [] }]) assert.equal(isTodayPicks(value), false);
});

// ---- running a bundle ----
test('a bundle session runs on its pick day and drops deleted cards', () => {
  const cards = [seen('a', 9), seen('b', 9)];
  const picks = refresh(undefined, one(cards));
  assert.deepEqual(startTodaySession(picks, 'f1', 'choice', cards), { day: TODAY, ids: ['a', 'b'] });
  assert.deepEqual(startTodaySession(picks, 'f1', 'choice', cards.slice(1)).ids, ['b']);
  assert.deepEqual(startTodaySession(picks, 'gone', 'choice', cards).ids, []);
});

test('a bundle left halfway resumes, and a finished one asks every card again', () => {
  const cards = [seen('a', 9), seen('b', 9), seen('c', 9)];
  const picks = refresh(undefined, one(cards));
  const half = answer(cards, ['a']);
  assert.deepEqual(todayProgress(picks, 'f1', 'choice', half), { total: 3, left: 2, done: false });
  assert.deepEqual(startTodaySession(picks, 'f1', 'choice', half).ids, ['b', 'c']);
  const all = answer(cards, ids(cards));
  assert.deepEqual(todayProgress(picks, 'f1', 'choice', all), { total: 3, left: 0, done: true });
  assert.deepEqual(startTodaySession(picks, 'f1', 'choice', all).ids, ['a', 'b', 'c']);
  // Marked done although one card was never asked.
  const marked = markTodayDone(picks, 'f1', 'choice', TODAY);
  assert.deepEqual(startTodaySession(marked, 'f1', 'choice', half).ids, ['a', 'b', 'c']);
});

test('markTodayDone ignores another day and unknown folders', () => {
  const picks = refresh(undefined, one([seen('a', 9)]));
  assert.equal(markTodayDone(picks, 'f1', 'choice', '2000-01-01'), picks);
  assert.equal(markTodayDone(picks, 'gone', 'choice', TODAY), picks);
  const done = markTodayDone(picks, 'f1', 'choice', TODAY);
  assert.deepEqual(done.folders.f1.done, ['choice']);
  assert.equal(markTodayDone(done, 'f1', 'choice', TODAY), done);
});

// ---- the exam ----
test('a sprint reviews what is likeliest forgotten on the exam day and keeps the new cards', () => {
  // Now 'fading' is remembered less, but 'fragile' will have dropped below it by the exam.
  const cards = [seen('fading', 40, 40), seen('fragile', 1, 3), ...many(30, (i) => fresh(`n${i}`))];
  assert.deepEqual(ids(reviewOrder(cards, RNOW).map((item) => item.card)), ['fading', 'fragile']);
  const picks = refresh(undefined, one(cards, 20, 1), RNOW, { examDate: EXAM });
  assert.equal(picks.sprintExam, EXAM);
  assert.deepEqual(reviewIds(picks), ['fragile']);
  assert.equal(picks.folders.f1.bundles.new.length, 20);
  assert.equal(refresh(undefined, one(cards), RNOW, { examDate: TODAY }).folders.f1.bundles.new.length, 20);
  assert.equal(refresh(undefined, one(cards), RNOW, { examDate: '2027-01-09' }).sprintExam, undefined);
});

test('changing the plan never changes today', () => {
  const cards = [seen('a', 5), ...many(40, (i) => fresh(`n${i}`))];
  const normal = refresh(undefined, one(cards));
  assert.equal(refresh(normal, one(cards), RNOW, { examDate: EXAM }), normal);
  const sprint = refresh(undefined, one(cards), RNOW, { examDate: EXAM });
  assert.equal(refresh(sprint, one(cards)), sprint);
  assert.equal(refresh(sprint, one(cards), RNOW + DAY).sprintExam, undefined);
});

// ---- web storage and hook ----
// Objects made inside the harness's VM have other prototypes; compare their JSON.
const same = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a ?? null)), JSON.parse(JSON.stringify(b ?? null)));

function todayHook(state) {
  const renderer = hookRenderer();
  const mockStore = (selector) => selector(state);
  const h = createHarness({}, new Map(), {
    react: renderer.react,
    [path.join(createHarness().root, 'store/useFlashcardStore.ts')]: { useFlashcardStore: mockStore },
  });
  const storage = h.load(path.join(h.root, 'services/todayStorage.ts'));
  const plans = h.load(path.join(h.root, 'services/examPlanStorage.ts'));
  const { useTodayPicks } = h.load(path.join(h.root, 'hooks/useTodayPicks.ts'));
  return { ...h, ...storage, ...plans, render: () => renderer.render(() => useTodayPicks()) };
}
// The hook picks against the real clock.
const known = (id, extra) => ({ ...seen(id, 0), memory: { ...seen(id, 0).memory, lastReview: Date.now() - 9 * DAY, due: Date.now() - DAY }, ...extra });
const signedIn = (extra = {}) => ({
  isAuthInitialized: true, isInitialSyncComplete: true, user: { uid: 'u1' }, folders: [folder('f1')],
  sets: [{ id: 's1', folderId: 'f1', title: 's', createdAt: 1, updatedAt: 1 }],
  cards: [known('a'), fresh('n')], ...extra,
});

test('cards in archived folders stay out of today picks', () => {
  const h = todayHook(signedIn({
    folders: [folder('f1'), { ...folder('f2'), archivedAt: 2 }],
    sets: [...signedIn().sets, { id: 's2', folderId: 'f2', title: 'hidden', createdAt: 1, updatedAt: 1 }],
    cards: [known('a'), known('b', { setId: 's2' })],
  }));
  assert.deepEqual(Object.keys(h.render().picks.folders), ['f1']);
});

test('today picks are stored per account and ignore broken or old data', () => {
  const h = todayHook(signedIn());
  const p = refresh(undefined, one([seen('a', 9)]));
  assert.equal(h.todayStorageKey('u1'), 'flashcards_today_v3:user:u1');
  assert.equal(h.saveTodayPicks(undefined, p), true);
  same(h.loadTodayPicks(undefined), p);
  assert.equal(h.loadTodayPicks('u1'), undefined);
  h.storage.set(h.todayStorageKey('u2'), '{');
  assert.equal(h.loadTodayPicks('u2'), undefined);
  h.storage.set(h.todayStorageKey('u3'), JSON.stringify({ day: p.day, bundles: { choice: [], list: [] }, done: [] }));
  assert.equal(h.loadTodayPicks('u3'), undefined);
});

test('useTodayPicks waits for initial sync', () => {
  const state = signedIn({ isInitialSyncComplete: false });
  const h = todayHook(state);
  assert.equal(h.render().picks, null);
  assert.equal(h.loadTodayPicks('u1'), undefined);
  state.isInitialSyncComplete = true;
  const { picks } = h.render();
  assert.equal(picks.day, localDay(Date.now()));
  same(picks.folders.f1.bundles, { choice: ['a'], list: [], new: ['n'] });
  same(h.loadTodayPicks('u1'), picks);
});

test('markDone records only the current day', () => {
  const h = todayHook(signedIn());
  const { picks, markDone } = h.render();
  markDone('f1', 'choice', '2000-01-01');
  same(h.render().picks.folders.f1.done, []);
  markDone('f1', 'choice', picks.day);
  same(h.render().picks.folders.f1.done, ['choice']);
  same(h.loadTodayPicks('u1').folders.f1.done, ['choice']);
});

test('useTodayPicks follows the exam plan', () => {
  const h = todayHook(signedIn());
  const examDate = addDays(localDay(Date.now()), 5);
  h.saveExamPlan('u1', { examDate });
  const { picks } = h.render();
  assert.equal(picks.sprintExam, examDate);
  same(picks.folders.f1.bundles.new, ['n']);
});

test('addMore stores the next cards for the quiz screen, or says why it could not', () => {
  const state = signedIn({ folders: [folder('f1', 1, 1)], cards: many(30, (i) => known(`c${i}`)) });
  const h = todayHook(state);
  h.render();
  state.cards = answer(state.cards, h.render().picks.folders.f1.bundles.choice, Date.now());
  h.render();
  assert.equal(h.render().addMore('gone', 'more-review'), 'none');
  assert.equal(h.render().addMore('f1', 'more-new'), 'none');
  const { setItem } = h.localStorage;
  h.localStorage.setItem = () => { throw new Error('write disabled'); };
  assert.equal(h.render().addMore('f1', 'more-review'), 'failed');
  h.localStorage.setItem = setItem;
  assert.equal(h.render().addMore('f1', 'more-review'), 'ready');
  assert.equal(h.loadTodayPicks('u1').folders.f1.bundles['more-review'].length, 20);
});

test('useScreenNow keeps one value across renders and moves on when the page is visible again', () => {
  const renderer = hookRenderer();
  const h = createHarness({}, new Map(), { react: renderer.react });
  const listeners = [];
  const doc = {
    visibilityState: 'visible',
    addEventListener: (type, fn) => listeners.push({ type, fn }),
    removeEventListener: (type, fn) => { const i = listeners.findIndex((l) => l.type === type && l.fn === fn); if (i >= 0) listeners.splice(i, 1); },
  };
  h.context.document = doc;
  const { useScreenNow } = h.load(path.join(h.root, 'hooks/useScreenNow.ts'));
  const first = renderer.render(() => useScreenNow());
  const wait = Date.now() + 5;
  while (Date.now() < wait);
  assert.equal(renderer.render(() => useScreenNow()), first);
  doc.visibilityState = 'hidden';
  listeners.forEach((l) => l.fn());
  assert.equal(renderer.render(() => useScreenNow()), first);
  doc.visibilityState = 'visible';
  listeners.forEach((l) => l.fn());
  assert.ok(renderer.render(() => useScreenNow()) > first);
  renderer.cleanup();
  assert.equal(listeners.length, 0);
});
