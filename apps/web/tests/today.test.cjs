const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  bundlePool,
  liveBundleIds,
  localDay,
  markTodayDone,
  pickTodayBundles,
  pickReviewBundles,
  refreshReviewPicks,
  refreshTodayPicks,
} = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));

const HOUR = 3600000;
const DAY = 24 * HOUR;
const now = Date.UTC(2026, 11, 17, 3);
const has = (card) => !card.noList;
const sets = [{ id: 's1', createdAt: 1 }];
const card = (id, familiarity, extra = {}) => ({
  id, setId: 's1', termRichText: id, definitionRichText: id, familiarity,
  familiarityAt: familiarity === undefined ? undefined : now - DAY, ...extra,
});
const ids = (list) => list.map((c) => c.id);

test('weak takes rated cards under 75, lowest first, at most 10', () => {
  const cards = [...Array.from({ length: 12 }, (_, i) => card(`w${String(i).padStart(2, '0')}`, i * 6)), card('u', undefined)];
  // scores 0,6,...,66 (12 cards under 75): lowest 10
  const { weak } = pickTodayBundles(cards, sets, has, now);
  assert.deepEqual(weak, ids(cards.slice(0, 10)));
  assert.ok(!weak.includes('u'));
});

test('ties break by familiarityAt then id', () => {
  const cards = [
    card('b', 10, { familiarityAt: now - 2 * DAY }),
    card('a', 10, { familiarityAt: now - 2 * DAY }),
    card('c', 10, { familiarityAt: now - 5 * DAY }),
  ];
  assert.deepEqual(pickTodayBundles(cards, sets, has, now).weak, ['c', 'a', 'b']);
});

test('polish takes 70-99 with list items, highest first, at most 5; 70-74 already in weak are not repeated', () => {
  const cards = [card('p72', 72), card('p85', 85), card('p90', 90), card('p99', 99), card('p100', 100), card('p95', 95, { noList: true })];
  const bundles = pickTodayBundles(cards, sets, has, now);
  assert.deepEqual(bundles.weak, ['p72']);
  assert.deepEqual(bundles.polish, ['p99', 'p90', 'p85']);
  const many = Array.from({ length: 7 }, (_, i) => card(`m${i}`, 80 + i));
  assert.equal(pickTodayBundles(many, sets, has, now).polish.length, 5);
});

test('stale takes rated cards answered 72h+ ago, oldest first; missing familiarityAt counts as oldest', () => {
  const cards = [
    card('h71', 90, { familiarityAt: now - 71 * HOUR }),
    card('h72', 100, { familiarityAt: now - 72 * HOUR }),
    card('d10', 100, { familiarityAt: now - 10 * DAY }),
    card('none', 100, { familiarityAt: undefined }),
  ];
  const bundles = pickTodayBundles(cards, sets, () => false, now);
  assert.deepEqual(bundles.stale, ['none', 'd10', 'h72']);
});

test('new takes unrated cards from the newest set first, then card order', () => {
  const twoSets = [{ id: 'A', createdAt: 1 }, { id: 'B', createdAt: 2 }];
  const cards = [
    { id: 'a1', setId: 'A', order: 0 }, { id: 'a0', setId: 'A', order: 1 },
    { id: 'b2', setId: 'B', order: 2 }, { id: 'b1', setId: 'B', order: 1 },
  ];
  assert.deepEqual(pickTodayBundles(cards, twoSets, has, now).new, ['b1', 'b2', 'a1', 'a0']);
});

test('no card is in two bundles', () => {
  const cards = Array.from({ length: 60 }, (_, i) => card(`c${i}`, i % 3 === 0 ? undefined : (i * 7) % 101, { familiarityAt: now - (i % 6) * DAY }));
  const bundles = pickTodayBundles(cards, sets, has, now);
  const all = Object.values(bundles).flat();
  assert.equal(new Set(all).size, all.length);
  assert.ok(bundles.weak.length <= 10 && bundles.stale.length <= 10 && bundles.new.length <= 10 && bundles.polish.length <= 5);
});

test('refreshTodayPicks picks fresh on a new day and keeps non-empty bundles after scores change', () => {
  const cards = [card('a', 10), card('b', 90), card('c', undefined)];
  const p = refreshTodayPicks(undefined, cards, sets, has, now);
  assert.equal(p.day, localDay(now));
  assert.deepEqual(p.done, []);
  const changed = cards.map((c) => (c.id === 'a' ? { ...c, familiarity: 95 } : c));
  assert.equal(refreshTodayPicks(p, changed, sets, has, now + HOUR), p);
  const tomorrow = refreshTodayPicks(p, changed, sets, has, now + DAY);
  assert.notEqual(tomorrow.day, p.day);
});

test('empty, not-done bundles fill when candidates appear', () => {
  const cards = [card('a', 10)];
  const p = refreshTodayPicks(undefined, cards, sets, has, now);
  assert.deepEqual(p.bundles.new, []);
  const more = [...cards, card('n1', undefined), card('n2', 20)];
  const filled = refreshTodayPicks(p, more, sets, has, now);
  assert.deepEqual(filled.bundles.new, ['n1']);
  assert.deepEqual(filled.bundles.weak, ['a']);
  const done = { ...p, done: ['new'] };
  assert.equal(refreshTodayPicks(done, more, sets, has, now), done);
});

test('deleted cards are dropped, not refilled', () => {
  const cards = [card('a', 10), card('b', 20), card('z', 30)];
  const p = refreshTodayPicks(undefined, cards, sets, has, now);
  const left = [card('x', 5)];
  assert.deepEqual(liveBundleIds(p, 'weak', left), []);
  assert.equal(refreshTodayPicks(p, left, sets, has, now), p);
  assert.deepEqual(liveBundleIds(p, 'weak', cards.slice(1)), ['b', 'z']);
});

test('markTodayDone ignores another day', () => {
  const p = refreshTodayPicks(undefined, [card('a', 10)], sets, has, now);
  assert.equal(markTodayDone(p, 'weak', '2000-01-01'), p);
  const done = markTodayDone(p, 'weak', p.day);
  assert.deepEqual(done.done, ['weak']);
  assert.equal(markTodayDone(done, 'weak', p.day), done);
});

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
  const { useTodayPicks } = h.load(path.join(h.root, 'hooks/useTodayPicks.ts'));
  return { ...h, ...storage, render: () => renderer.render(() => useTodayPicks()) };
}
const signedIn = (extra = {}) => ({
  isAuthInitialized: true, isInitialSyncComplete: true, user: { uid: 'u1' }, folders: [],
  sets: [{ id: 's1', title: 's', createdAt: 1, updatedAt: 1 }],
  cards: [card('a', 10), card('n', undefined)], ...extra,
});

test('cards in archived folders stay out of today picks', () => {
  const h = todayHook(signedIn({
    folders: [{ id: 'f1', title: 'f', createdAt: 1, archivedAt: 2 }],
    sets: [{ id: 's1', title: 's', createdAt: 1, updatedAt: 1 }, { id: 's2', folderId: 'f1', title: 'hidden', createdAt: 1, updatedAt: 1 }],
    cards: [card('a', 10), { ...card('b', 10), setId: 's2' }],
  }));
  const { picks } = h.render();
  same(picks.bundles.weak, ['a']);
});

test('today picks are stored per account and ignore broken data', () => {
  const h = todayHook(signedIn());
  const p = refreshTodayPicks(undefined, [card('a', 10)], sets, has, now);
  h.saveTodayPicks(undefined, p);
  h.saveTodayPicks('u1', { ...p, done: ['weak'] });
  same(h.loadTodayPicks(undefined), p);
  same(h.loadTodayPicks('u1').done, ['weak']);
  h.storage.set(h.todayStorageKey('u2'), '{');
  assert.equal(h.loadTodayPicks('u2'), undefined);
  h.storage.set(h.todayStorageKey('u3'), JSON.stringify({ day: 1 }));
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
  same(picks.bundles.weak, ['a']);
  same(h.loadTodayPicks('u1'), picks);
});

test("useTodayPicks keeps the day's bundles when scores change", () => {
  const state = signedIn();
  const h = todayHook(state);
  const first = h.render().picks;
  state.cards = state.cards.map((c) => ({ ...c, familiarity: 99 }));
  same(h.render().picks.bundles, first.bundles);
});

test('markDone records only the current day', () => {
  const h = todayHook(signedIn());
  const { picks, markDone } = h.render();
  markDone('weak', '2000-01-01');
  same(h.render().picks.done, []);
  markDone('weak', picks.day);
  same(h.render().picks.done, ['weak']);
  same(h.loadTodayPicks('u1').done, ['weak']);
});

test('a bundle quiz continues the study step it came from, even after midnight', () => {
  const { startTodaySession } = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));
  const cards = [card('a', 10), card('b', 20)];
  const today = refreshTodayPicks(undefined, cards, sets, has, now);
  assert.deepEqual(startTodaySession(today, 'weak', cards), { day: today.day, ids: ['a', 'b'] });
  const carried = { day: '2026-12-16', ids: ['b', 'gone'] };
  assert.deepEqual(startTodaySession(today, 'weak', cards, carried), { day: '2026-12-16', ids: ['b'] });
});

// ---- review bundles (FSRS due dates) ----
const RNOW = new Date(2027, 0, 10, 12).getTime();
const END = new Date(2027, 0, 11).getTime();
const mem = (due, stability = 5) => ({ stability, difficulty: 5, due, lastReview: RNOW - 10 * DAY, reps: 2, lapses: 0 });
const rcard = (id, memory, extra = {}) => ({ id, setId: 's1', termRichText: id, definitionRichText: id, memory, ...extra });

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
  const saved = { day, bundles: { choice: ['a'], list: [] }, done: [] };
  const next = refreshReviewPicks(saved, cards, has, RNOW);
  assert.deepEqual(next.bundles.choice, ['a']);
  assert.deepEqual(next.bundles.list, ['S']);

  const doneSaved = { day, bundles: { choice: ['a'], list: [] }, done: ['list'] };
  assert.equal(refreshReviewPicks(doneSaved, cards, has, RNOW), doneSaved);

  const stale = { day: '2027-01-09', bundles: { choice: ['zzz'], list: [] }, done: ['choice'] };
  const fresh = refreshReviewPicks(stale, cards, has, RNOW);
  assert.equal(fresh.day, day);
  assert.deepEqual(fresh.bundles, { choice: ['a', 'b'], list: ['S'] });
  assert.deepEqual(fresh.done, []);
});
