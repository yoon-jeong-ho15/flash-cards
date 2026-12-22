const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  addDays,
  bundlePool,
  liveBundleIds,
  localDay,
  isReviewPicks,
  markTodayDone,
  pickNewCards,
  pickReviewBundles,
  pickSprintBundles,
  refreshReviewPicks,
  reviewBacklog,
  startTodaySession,
  todayProgress,
} = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));

const HOUR = 3600000;
const DAY = 24 * HOUR;
const has = (card) => !card.noList;
const ids = (list) => list.map((c) => c.id);
const RNOW = new Date(2027, 0, 10, 12).getTime();
const END = new Date(2027, 0, 11).getTime();
const mem = (due, stability = 5) => ({ stability, difficulty: 5, due, lastReview: RNOW - 10 * DAY, reps: 2, lapses: 0 });
const rcard = (id, memory, extra = {}) => ({ id, setId: 's1', termRichText: id, definitionRichText: id, memory, ...extra });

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

// ---- web storage and hook ----
// Objects made inside the harness's VM have other prototypes; compare their JSON.
const same = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a ?? null)), JSON.parse(JSON.stringify(b ?? null)));
const { createHarness } = require('./support.cjs');
const { hookRenderer } = require('./hookRenderer.cjs');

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
const overdue = (id, extra) => rcard(id, mem(Date.now() - DAY), extra);
const signedIn = (extra = {}) => ({
  isAuthInitialized: true, isInitialSyncComplete: true, user: { uid: 'u1' }, folders: [],
  sets: [{ id: 's1', title: 's', createdAt: 1, updatedAt: 1 }],
  cards: [overdue('a'), rcard('n', undefined)], ...extra,
});

test('cards in archived folders stay out of today picks', () => {
  const h = todayHook(signedIn({
    folders: [{ id: 'f1', title: 'f', createdAt: 1, archivedAt: 2 }],
    sets: [{ id: 's1', title: 's', createdAt: 1, updatedAt: 1 }, { id: 's2', folderId: 'f1', title: 'hidden', createdAt: 1, updatedAt: 1 }],
    cards: [overdue('a'), { ...overdue('b'), setId: 's2' }],
  }));
  const { picks } = h.render();
  same(picks.bundles, { choice: ['a'], list: [], new: [], weak: [] });
});

test('today picks are stored per account and ignore broken or old data', () => {
  const h = todayHook(signedIn());
  const p = refreshReviewPicks(undefined, [rcard('a', mem(RNOW - DAY))], has, RNOW);
  assert.ok(h.todayStorageKey('u1').startsWith('flashcards_today_v2:'));
  h.saveTodayPicks(undefined, p);
  h.saveTodayPicks('u1', { ...p, done: ['choice'] });
  same(h.loadTodayPicks(undefined), p);
  same(h.loadTodayPicks('u1').done, ['choice']);
  h.storage.set(h.todayStorageKey('u2'), '{');
  assert.equal(h.loadTodayPicks('u2'), undefined);
  h.storage.set(h.todayStorageKey('u3'), JSON.stringify({ day: 1 }));
  assert.equal(h.loadTodayPicks('u3'), undefined);
  const old = { day: p.day, bundles: { weak: [], stale: [], new: [], polish: [] }, done: ['weak'] };
  h.storage.set(h.todayStorageKey('u4'), JSON.stringify(old));
  assert.equal(h.loadTodayPicks('u4'), undefined);
  h.storage.set('flashcards_today_v1:user:u5', JSON.stringify(old));
  assert.equal(h.loadTodayPicks('u5'), undefined);
});

test('useTodayPicks waits for initial sync', () => {
  const state = signedIn({ isInitialSyncComplete: false });
  const h = todayHook(state);
  assert.equal(h.render().picks, null);
  assert.equal(h.loadTodayPicks('u1'), undefined);
  state.isInitialSyncComplete = true;
  const { picks } = h.render();
  assert.equal(picks.day, localDay(Date.now()));
  same(picks.bundles, { choice: ['a'], list: [], new: ['n'], weak: [] });
  same(h.loadTodayPicks('u1'), picks);
});

test("useTodayPicks keeps the day's bundles when memory changes", () => {
  const state = signedIn();
  const h = todayHook(state);
  const first = h.render().picks;
  state.cards = state.cards.map((c) => (c.memory ? { ...c, memory: mem(Date.now() + 30 * DAY) } : c));
  same(h.render().picks.bundles, first.bundles);
});

test('markDone records only the current day', () => {
  const h = todayHook(signedIn());
  const { picks, markDone } = h.render();
  markDone('choice', '2000-01-01');
  same(h.render().picks.done, []);
  markDone('choice', picks.day);
  same(h.render().picks.done, ['choice']);
  same(h.loadTodayPicks('u1').done, ['choice']);
});

test('a bundle session runs on its pick day and drops deleted cards', () => {
  const cards = [rcard('a', mem(RNOW - DAY)), rcard('b', mem(RNOW - DAY))];
  const picks = refreshReviewPicks(undefined, cards, has, RNOW);
  assert.deepEqual(startTodaySession(picks, 'choice', cards), { day: picks.day, ids: ['a', 'b'] });
  assert.deepEqual(startTodaySession(picks, 'choice', cards.slice(1)), { day: picks.day, ids: ['b'] });
  assert.deepEqual(liveBundleIds(picks, 'list', cards), []);
});

test('markTodayDone ignores another day', () => {
  const p = refreshReviewPicks(undefined, [rcard('a', mem(RNOW - DAY))], has, RNOW);
  assert.equal(markTodayDone(p, 'choice', '2000-01-01'), p);
  const done = markTodayDone(p, 'choice', p.day);
  assert.deepEqual(done.done, ['choice']);
  assert.equal(markTodayDone(done, 'choice', p.day), done);
});

// ---- review bundles (FSRS due dates) ----
test('today picks cards due before tomorrow', () => {
  const cards = [
    rcard('a', mem(END - 60000)),
    rcard('b', mem(END)),
    rcard('c', mem(RNOW - 3 * DAY)),
    rcard('n', undefined),
  ];
  const picks = pickReviewBundles(cards, has, RNOW);
  assert.deepEqual(picks.choice, ['c', 'a']);
  assert.deepEqual(picks.list, []);
});

test('stable cards with list items go to list review', () => {
  const due = RNOW - DAY;
  const cards = [
    rcard('s21L', mem(due, 21)),
    rcard('s20L', mem(due, 20.9)),
    rcard('s21', mem(due, 21), { noList: true }),
  ];
  const picks = pickReviewBundles(cards, has, RNOW);
  assert.deepEqual(picks.list, ['s21L']);
  assert.deepEqual(picks.choice, ['s20L', 's21']);
});

test('review bundles sort by due, then id, and never share a card', () => {
  const cards = [
    rcard('b', mem(RNOW - DAY)),
    rcard('a', mem(RNOW - DAY)),
    rcard('z', mem(RNOW - 5 * DAY)),
    rcard('L', mem(RNOW - 2 * DAY, 30)),
  ];
  const picks = pickReviewBundles(cards, has, RNOW);
  assert.deepEqual(picks.choice, ['z', 'a', 'b']);
  assert.deepEqual(picks.list, ['L']);
  assert.deepEqual(picks.choice.filter((id) => picks.list.includes(id)), []);
});

test('legacy-only cards are due from their seeded date', () => {
  const cards = [
    { id: 'L', setId: 's1', familiarity: 30, familiarityAt: RNOW - 2 * DAY },
    { id: 'M', setId: 's1', familiarity: 80, familiarityAt: RNOW - 2 * DAY },
  ];
  const picks = pickReviewBundles(cards, has, RNOW);
  assert.deepEqual(picks.choice, ['L']);
  assert.deepEqual(picks.list, []);
});

test('refreshReviewPicks keeps the day and fills only empty bundles', () => {
  const day = localDay(RNOW);
  const cards = [rcard('a', mem(RNOW - DAY)), rcard('b', mem(RNOW - DAY)), rcard('S', mem(RNOW - DAY, 30))];
  const saved = { day, bundles: { choice: ['a'], list: [], new: [] }, done: [] };
  const next = refreshReviewPicks(saved, cards, has, RNOW);
  assert.deepEqual(next.bundles.choice, ['a']);
  assert.deepEqual(next.bundles.list, ['S']);

  const doneSaved = { day, bundles: { choice: ['a'], list: [], new: [] }, done: ['list'] };
  assert.equal(refreshReviewPicks(doneSaved, cards, has, RNOW), doneSaved);

  const stale = { day: '2027-01-09', bundles: { choice: ['zzz'], list: [], new: [] }, done: ['choice'] };
  const fresh = refreshReviewPicks(stale, cards, has, RNOW);
  assert.equal(fresh.day, day);
  assert.deepEqual(fresh.bundles, { choice: ['a', 'b'], list: ['S'], new: [], weak: [] });
  assert.deepEqual(fresh.done, []);
});

test('isReviewPicks accepts only the current bundle kinds', () => {
  assert.equal(isReviewPicks({ day: '2027-01-10', bundles: { choice: ['a'], list: [] }, done: ['list'] }), true);
  assert.equal(isReviewPicks({ day: '2027-01-10', bundles: { weak: [], stale: [], new: [], polish: [] }, done: [] }), false);
  assert.equal(isReviewPicks({ day: '2027-01-10', bundles: { choice: [], list: [] }, done: ['stale'] }), false);
  assert.equal(isReviewPicks({ day: '2027-01-10', bundles: { choice: [1], list: [] }, done: [] }), false);
  assert.equal(isReviewPicks(undefined), false);
});

test('refreshReviewPicks does not refill a bundle whose picked card was deleted', () => {
  const day = localDay(RNOW);
  const saved = { day, bundles: { choice: ['gone'], list: [], new: [] }, done: [] };
  const cards = [rcard('b', mem(RNOW - DAY))];
  assert.equal(refreshReviewPicks(saved, cards, has, RNOW), saved);
});

const dueCards = (n, prefix, stability) =>
  Array.from({ length: n }, (_, i) => rcard(`${prefix}${i}`, mem(RNOW - (200 - i) * HOUR, stability)));

test('today picks at most 100 cards across both bundles, earliest due first', () => {
  const picks = pickReviewBundles([...dueCards(60, 'c'), ...dueCards(60, 'L', 30)], has, RNOW);
  assert.deepEqual(picks.choice, Array.from({ length: 50 }, (_, i) => `c${i}`));
  assert.deepEqual(picks.list, Array.from({ length: 50 }, (_, i) => `L${i}`));
});

test('filling an empty bundle later stays within 100 cards for the day', () => {
  const day = localDay(RNOW);
  const choice = dueCards(98, 'c');
  const cards = [...choice, ...dueCards(5, 'L', 30)];
  const saved = { day, bundles: { choice: ids(choice), list: [], new: [] }, done: ['choice'] };
  assert.deepEqual(refreshReviewPicks(saved, cards, has, RNOW).bundles.list, ['L0', 'L1']);

  const full = { day, bundles: { choice: ids(dueCards(100, 'c')), list: [], new: [] }, done: ['choice'] };
  assert.equal(refreshReviewPicks(full, cards, has, RNOW), full);
});

test("a same-day pick saved before the daily limit is picked again unless a bundle is finished", () => {
  const day = localDay(RNOW);
  const cards = dueCards(130, 'c');
  const saved = { day, bundles: { choice: ids(cards), list: [], new: [] }, done: [] };
  assert.deepEqual(refreshReviewPicks(saved, cards, has, RNOW).bundles.choice, ids(cards.slice(0, 100)));
  const finished = { ...saved, done: ['choice'] };
  assert.equal(refreshReviewPicks(finished, cards, has, RNOW), finished);
});

// ---- cards often got wrong ----
const weakCard = (id, due, lapses = 2, stability = 5) => rcard(id, { ...mem(due, stability), lapses });

test('due cards forgotten twice or more go to the weak bundle only, until they are stable', () => {
  const due = RNOW - DAY;
  const cards = [
    weakCard('once', due, 1),
    weakCard('twice', due),
    weakCard('older', due - DAY, 5),
    weakCard('stable', due, 4, 21),
    weakCard('later', END, 9),
  ];
  const picks = pickReviewBundles(cards, has, RNOW);
  assert.deepEqual(picks.weak, ['older', 'twice']);
  assert.deepEqual(picks.choice, ['once']);
  assert.deepEqual(picks.list, ['stable']);
});

test('weak cards come first within the 100 reviews of a day', () => {
  const cards = [...dueCards(110, 'c'), weakCard('w', RNOW)];
  const picks = pickReviewBundles(cards, has, RNOW);
  assert.deepEqual(picks.weak, ['w']);
  assert.deepEqual(picks.choice, Array.from({ length: 99 }, (_, i) => `c${i}`));
});

test('a same-day pick saved before the weak bundle keeps its cards and never repeats one', () => {
  const saved = { day: localDay(RNOW), bundles: { choice: ['a'], list: ['S'], new: [] }, done: [] };
  assert.equal(isReviewPicks(saved), true);
  assert.equal(isReviewPicks({ ...saved, bundles: { ...saved.bundles, weak: [1] } }), false);
  assert.equal(refreshReviewPicks(saved, [weakCard('a', RNOW - DAY)], has, RNOW), saved);
  const next = refreshReviewPicks(saved, [weakCard('a', RNOW - DAY), weakCard('b', RNOW - DAY)], has, RNOW);
  assert.deepEqual(next.bundles, { ...saved.bundles, weak: ['b'] });
});

// ---- today's new cards ----
const freshCards = (n) => Array.from({ length: n }, (_, i) => rcard(`n${i}`, undefined));

test("today's new cards are 20 random cards without memory, the same on every device that day", () => {
  const cards = [...freshCards(200), ...dueCards(5, 'c'), { id: 'legacy', setId: 's1', familiarity: 16 }];
  const picked = pickNewCards(cards, '2027-01-10');
  assert.equal(picked.length, 20);
  assert.ok(picked.every((id) => id.startsWith('n')));
  assert.deepEqual(pickNewCards([...cards].reverse(), '2027-01-10'), picked);
  assert.notDeepEqual(pickNewCards(cards, '2027-01-11'), picked);
  assert.deepEqual(pickNewCards(freshCards(3), '2027-01-10').sort(), ['n0', 'n1', 'n2']);
});

test("today's new cards stay fixed for the day after they are answered", () => {
  const cards = freshCards(30);
  const picks = refreshReviewPicks(undefined, cards, has, RNOW);
  assert.equal(picks.bundles.new.length, 20);
  const answered = cards.map((card) => (picks.bundles.new.includes(card.id) ? { ...card, memory: mem(END + 3 * DAY) } : card));
  assert.equal(refreshReviewPicks(picks, answered, has, RNOW), picks);
});

test('a same-day pick saved without new cards gets them and keeps its reviews', () => {
  const saved = { day: localDay(RNOW), bundles: { choice: ['a'], list: ['S'] }, done: ['choice'] };
  assert.equal(isReviewPicks(saved), true);
  const next = refreshReviewPicks(saved, [rcard('a', mem(RNOW - DAY)), ...freshCards(30)], has, RNOW);
  assert.deepEqual(next.bundles.choice, ['a']);
  assert.deepEqual(next.done, ['choice']);
  assert.equal(next.bundles.new.length, 20);
});

test('picking reviews again over the limit keeps the new cards and their finish', () => {
  const cards = dueCards(130, 'c');
  const saved = { day: localDay(RNOW), bundles: { choice: ids(cards), list: [], new: ['n1'] }, done: ['new'] };
  const next = refreshReviewPicks(saved, cards, has, RNOW);
  assert.equal(next.bundles.choice.length, 100);
  assert.deepEqual(next.bundles.new, ['n1']);
  assert.deepEqual(next.done, ['new']);
});

// ---- resuming a bundle ----
const answeredAt = (id, lastReview) => rcard(id, { ...mem(lastReview + 3 * DAY), lastReview });

test('a bundle left halfway resumes with the cards not answered today', () => {
  const day = localDay(RNOW);
  const picks = { day, bundles: { choice: ['a', 'b', 'c'], list: [], new: ['n', 'm'] }, done: [] };
  const cards = [
    answeredAt('a', RNOW - HOUR),
    answeredAt('b', RNOW - 20 * HOUR),
    rcard('c', mem(RNOW - DAY)),
    answeredAt('n', RNOW),
    rcard('m', undefined),
  ];
  assert.deepEqual(todayProgress(picks, 'choice', cards), { total: 3, left: 2, done: false });
  assert.deepEqual(startTodaySession(picks, 'choice', cards).ids, ['b', 'c']);
  assert.deepEqual(todayProgress(picks, 'new', cards), { total: 2, left: 1, done: false });
  assert.deepEqual(startTodaySession(picks, 'new', cards).ids, ['m']);
});

test('a bundle with every card answered is done, and starting it again asks every card', () => {
  const day = localDay(RNOW);
  const cards = [answeredAt('a', RNOW - HOUR), answeredAt('b', RNOW)];
  const picks = { day, bundles: { choice: ['a', 'b'], list: [], new: [] }, done: [] };
  assert.deepEqual(todayProgress(picks, 'choice', cards), { total: 2, left: 0, done: true });
  assert.deepEqual(startTodaySession(picks, 'choice', cards).ids, ['a', 'b']);
});

test('a finished bundle starts over with every card even if one was never asked', () => {
  const day = localDay(RNOW);
  const cards = [answeredAt('a', RNOW), rcard('b', mem(RNOW - DAY))];
  const picks = { day, bundles: { choice: ['a', 'b'], list: [], new: [] }, done: ['choice'] };
  assert.deepEqual(todayProgress(picks, 'choice', cards), { total: 2, left: 0, done: true });
  assert.deepEqual(startTodaySession(picks, 'choice', cards).ids, ['a', 'b']);
});

test('an old score dated today does not count as answered', () => {
  const picks = { day: localDay(RNOW), bundles: { choice: ['L'], list: [], new: [] }, done: [] };
  const cards = [{ id: 'L', setId: 's1', familiarity: 16, familiarityAt: RNOW }];
  assert.equal(todayProgress(picks, 'choice', cards).left, 1);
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

// ---- the exam plan ----
const EXAM = '2027-01-20';
const at = (id, stability, extra = {}) => rcard(id, { ...mem(RNOW + 30 * DAY, stability), lastReview: RNOW - DAY, ...extra });

test('a sprint picks the cards least likely to be recalled on the exam day, due or not', () => {
  const cards = [at('strong', 60), at('weakest', 2), at('mid', 10), at('lapsed', 5, { lapses: 2 }),
    at('today', 1, { lastReview: RNOW - HOUR }), rcard('new', undefined)];
  const picks = pickSprintBundles(cards, has, RNOW, EXAM);
  assert.deepEqual(picks, { choice: ['weakest', 'mid'], list: ['strong'], weak: ['lapsed'] });
});

test('a sprint picks 100 cards at most and breaks ties by id', () => {
  const cards = Array.from({ length: 110 }, (_, i) => at(`c${String(i).padStart(3, '0')}`, 5));
  assert.deepEqual(pickSprintBundles([...cards].reverse(), has, RNOW, EXAM).choice, ids(cards.slice(0, 100)));
});

test('a sprint day has no new cards and stays fixed', () => {
  const cards = [at('a', 5), ...freshCards(30)];
  const picks = refreshReviewPicks(undefined, cards, has, RNOW, { examDate: EXAM });
  assert.deepEqual(picks.rule, { newCards: 0, sprintExam: EXAM });
  assert.deepEqual(picks.bundles, { choice: ['a'], list: [], weak: [], new: [] });
  assert.equal(refreshReviewPicks(picks, cards, has, RNOW, { examDate: EXAM }), picks);
});

test('a sprint with few cards shows only those', () => {
  const picks = refreshReviewPicks(undefined, freshCards(30), has, RNOW, { examDate: EXAM });
  assert.deepEqual(picks.bundles, { choice: [], list: [], weak: [], new: [] });
});

test('changing the plan never changes today', () => {
  const cards = [at('a', 5), at('s', 30), ...freshCards(40)];
  const normal = refreshReviewPicks(undefined, cards, has, RNOW);
  assert.equal(refreshReviewPicks(normal, cards, has, RNOW, { examDate: EXAM, slowNew: true }), normal);
  const sprint = refreshReviewPicks(undefined, cards, has, RNOW, { examDate: EXAM });
  assert.equal(refreshReviewPicks(sprint, cards, has, RNOW), sprint);
  const next = refreshReviewPicks(sprint, cards, has, RNOW + DAY);
  assert.deepEqual(next.rule, { newCards: 20 });
  assert.equal(next.bundles.new.length, 20);
});

test('slow days pick the first 10 of the same 20 cards until the backlog is 50', () => {
  const plan = { slowNew: true };
  const normal = refreshReviewPicks(undefined, [...dueCards(151, 'c'), ...freshCards(40)], has, RNOW);
  const slow = refreshReviewPicks(undefined, [...dueCards(151, 'c'), ...freshCards(40)], has, RNOW, plan);
  assert.equal(reviewBacklog(dueCards(151, 'c'), slow), 51);
  assert.deepEqual(slow.rule, { newCards: 10 });
  assert.deepEqual(slow.bundles.new, normal.bundles.new.slice(0, 10));
  const back = refreshReviewPicks(undefined, [...dueCards(150, 'c'), ...freshCards(40)], has, RNOW, plan);
  assert.deepEqual(back.rule, { newCards: 20, resumed: true });
  assert.equal(back.bundles.new.length, 20);
});

test('picks saved before rules existed are kept', () => {
  const cards = [...dueCards(3, 'c'), ...freshCards(40)];
  const saved = { day: localDay(RNOW), bundles: { choice: ['c0'], list: [], weak: [], new: ids(freshCards(10)) }, done: [] };
  assert.equal(isReviewPicks(saved), true);
  assert.deepEqual(refreshReviewPicks(saved, cards, has, RNOW, { examDate: EXAM }).bundles.new, saved.bundles.new);
  assert.equal(isReviewPicks({ ...saved, rule: { newCards: '20' } }), false);
});

test('useTodayPicks returns to 20 new cards once', () => {
  const h = todayHook(signedIn());
  h.saveTodayPicks('u1', { day: '2000-01-01', bundles: { choice: [], list: [], weak: [], new: [] }, done: [] });
  h.saveExamPlan('u1', { slowNew: true });
  same(h.render().picks.rule, { newCards: 20, resumed: true });
  same(h.loadExamPlan('u1'), {});
  // Slowing down again the same day waits for tomorrow instead of being undone.
  h.saveExamPlan('u1', { slowNew: true });
  h.render();
  same(h.loadExamPlan('u1'), { slowNew: true });
});

test('useTodayPicks follows the exam plan', () => {
  const h = todayHook(signedIn());
  const examDate = addDays(localDay(Date.now()), 5);
  h.saveExamPlan('u1', { examDate });
  const { picks } = h.render();
  same(picks.rule, { newCards: 0, sprintExam: examDate });
  same(picks.bundles.new, []);
});
