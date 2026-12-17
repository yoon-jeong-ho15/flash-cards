const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  bundlePool,
  liveBundleIds,
  localDay,
  markTodayDone,
  pickTodayBundles,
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
