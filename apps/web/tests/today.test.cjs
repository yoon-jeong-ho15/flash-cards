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
  mergeTodayPicks,
  parseDailyAmount,
  pickNewCards,
  recordTodayResult,
  refreshTodayPicks,
  reviewOrder,
  sameTodayPicks,
  startTodaySession,
  todayFolders,
  todayGroups,
  todayProgress,
} = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));
const { createHarness } = require('./support.cjs');
const { hookRenderer } = require('./hookRenderer.cjs');

const HOUR = 3600000;
const DAY = 24 * HOUR;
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
const refresh = (saved, groups, now = RNOW) => refreshTodayPicks(saved, groups, has, now);
const reviewIds = (picks, key = 'f1') => [...picks.folders[key].bundles.choice, ...picks.folders[key].bundles.list];
const blocks = (picks, groups, now = RNOW) =>
  Object.fromEntries(todayFolders(picks, groups, now).map((item) => [item.key, Object.fromEntries(item.blocks.map((b) => [b.key, b]))]));

test("bundlePool returns every card of the bundle's sets", () => {
  const cards = [
    { id: '1a', setId: 's1' }, { id: '1b', setId: 's1' }, { id: '1c', setId: 's1' },
    { id: '2a', setId: 's2' }, { id: '2b', setId: 's2' }, { id: '3a', setId: 's3' },
  ];
  assert.deepEqual(ids(bundlePool(cards, ['1b', '2a'])), ['1a', '1b', '1c', '2a', '2b']);
});

test('addDays counts on the calendar', () => {
  assert.equal(addDays('2027-02-27', 2), '2027-03-01');
  assert.equal(addDays('2027-03-13', 2), '2027-03-15'); // US daylight saving starts in between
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
  const picks = refresh(undefined, one(cards));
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
  assert.deepEqual(todayFolders(refresh(noNew, one(cards, 0, 0)), one(cards, 0, 0), RNOW), []);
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
  // Saved by a version that still had an exam date.
  assert.equal(isTodayPicks({ ...picks, sprintExam: '2027-01-20' }), true);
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
  assert.deepEqual(startTodaySession(picks, 'f1', 'choice', half), { day: TODAY, ids: ['b', 'c'], answeredEarlier: { right: [], wrong: [], unknown: ['a'] } });
  // A card deleted after it was answered no longer counts.
  assert.equal(startTodaySession(picks, 'f1', 'choice', half.slice(1)).answeredEarlier, undefined);
  const all = answer(cards, ids(cards));
  assert.deepEqual(todayProgress(picks, 'f1', 'choice', all), { total: 3, left: 0, done: true });
  assert.deepEqual(startTodaySession(picks, 'f1', 'choice', all), { day: TODAY, ids: ['a', 'b', 'c'] });
  // Marked done although one card was never asked.
  const marked = markTodayDone(picks, 'f1', 'choice', TODAY);
  assert.deepEqual(startTodaySession(marked, 'f1', 'choice', half).ids, ['a', 'b', 'c']);
});

test('a resumed bundle knows which earlier answers were right, wrong or given elsewhere', () => {
  const cards = [seen('a', 9), seen('b', 9), seen('c', 9), seen('d', 9)];
  const RIGHT = { kind: 'choice', correct: true };
  let picks = refresh(undefined, one(cards));
  picks = recordTodayResult(picks, cards[0], RIGHT, RNOW);
  picks = recordTodayResult(picks, cards[1], { kind: 'list', hits: 1, total: 2 }, RNOW);
  const before = (...answered) => startTodaySession(picks, 'f1', 'choice', answer(cards, answered)).answeredEarlier;
  assert.deepEqual(before('a', 'b'), { right: ['a'], wrong: ['b'], unknown: [] });
  // c was answered on another device.
  assert.deepEqual(before('a', 'b', 'c'), { right: ['a'], wrong: ['b'], unknown: ['c'] });
  assert.equal(isTodayPicks(JSON.parse(JSON.stringify(picks))), true);
  assert.equal(isTodayPicks({ ...picks, results: { a: 'yes' } }), false);
  // The results stay when the picks are refreshed the same day, and go with the day.
  assert.deepEqual(refresh(picks, one([...cards, seen('e', 9, 5, { setId: 's0' })])).results, { a: true, b: false });
  assert.equal(refresh(picks, one(cards), RNOW + DAY).results, undefined);
});

test("only the day's first answer to a picked card is kept", () => {
  const cards = [seen('a', 9)];
  const picks = refresh(undefined, one(cards));
  const RIGHT = { kind: 'choice', correct: true };
  assert.equal(recordTodayResult(picks, answer(cards, ['a'])[0], RIGHT, RNOW), picks);
  assert.equal(recordTodayResult(picks, seen('other', 9), RIGHT, RNOW), picks);
  assert.equal(recordTodayResult(picks, cards[0], RIGHT, RNOW + DAY), picks);
});

test('markTodayDone ignores another day and unknown folders', () => {
  const picks = refresh(undefined, one([seen('a', 9)]));
  assert.equal(markTodayDone(picks, 'f1', 'choice', '2000-01-01'), picks);
  assert.equal(markTodayDone(picks, 'gone', 'choice', TODAY), picks);
  const done = markTodayDone(picks, 'f1', 'choice', TODAY);
  assert.deepEqual(done.folders.f1.done, ['choice']);
  assert.equal(markTodayDone(done, 'f1', 'choice', TODAY), done);
});

// ---- the same day on two devices ----
const MIN = 60000;
/** Both orders of merging must give the same list, and merging again must change nothing. */
const merge = (a, b) => {
  const merged = mergeTodayPicks(a, b);
  assert.ok(sameTodayPicks(merged, mergeTodayPicks(b, a)), 'the order of merging does not matter');
  assert.ok(sameTodayPicks(merged, mergeTodayPicks(merged, a)) && sameTodayPicks(merged, mergeTodayPicks(merged, b)));
  assert.equal(isTodayPicks(JSON.parse(JSON.stringify(merged))), true);
  return merged;
};
const RIGHT = { kind: 'choice', correct: true };
const WRONG = { kind: 'choice', correct: false };

test('a device that opens after the other answered goes on with the first list', () => {
  const cards = [...many(30, (i) => seen(`r${String(i).padStart(2, '0')}`, 60 - i)), ...many(20, (i) => fresh(`n${i}`))];
  let phone = refresh(undefined, one(cards, 5, 10));
  const [a, b] = phone.folders.f1.bundles.choice;
  phone = recordTodayResult(phone, cards.find((c) => c.id === a), RIGHT, RNOW);
  phone = recordTodayResult(phone, cards.find((c) => c.id === b), WRONG, RNOW);
  const synced = answer(cards, [a, b]);
  const web = refresh(undefined, one(synced, 5, 10), RNOW + MIN);
  assert.notDeepEqual(web.folders.f1.bundles.choice, phone.folders.f1.bundles.choice);
  const merged = merge(web, phone);
  assert.ok(sameTodayPicks(merged, phone));
  assert.equal(refresh(merged, one(synced, 5, 10), RNOW + MIN), merged);
  const session = startTodaySession(merged, 'f1', 'choice', synced);
  assert.equal(session.ids.length, 8);
  assert.deepEqual(session.answeredEarlier, { right: [a], wrong: [b], unknown: [] });
});

test('answers given on both devices add up, and a card once wrong stays wrong', () => {
  const cards = [seen('a', 9), seen('b', 9), seen('c', 9)];
  const start = refresh(undefined, one(cards));
  const give = (picks, ...answers) => answers.reduce((p, [i, value]) => recordTodayResult(p, cards[i], value, RNOW), picks);
  const merged = merge(give(start, [0, RIGHT], [1, WRONG]), give(start, [1, RIGHT], [2, RIGHT]));
  assert.deepEqual(merged.results, { a: true, b: false, c: true });
});

test('a list picked again for a changed setting replaces the older one', () => {
  const cards = many(60, (i) => seen(`r${i}`, 60 - i / 2));
  const old = refresh(undefined, one(cards, 0, 10));
  const changed = refresh(old, one(cards, 0, 30), RNOW + MIN);
  assert.equal(reviewIds(merge(old, changed)).length, 30);
  assert.equal(merge(old, changed).folders.f1.reviewPerDay, 30);
});

test('a block without cards never hides the other device’s cards', () => {
  const early = refresh(undefined, one([seen('a', 9)]));
  const late = refresh(undefined, one([seen('a', 9), fresh('n')]), RNOW + MIN);
  assert.deepEqual(merge(early, late).folders.f1.bundles.new, ['n']);
});

test('extra batches and finished bundles carry over', () => {
  const cards = many(60, (i) => fresh(`n${i}`));
  const base = refresh(undefined, one(cards, 5));
  const answered = answer(cards, base.folders.f1.bundles.new);
  const finished = markTodayDone(base, 'f1', 'new', TODAY);
  assert.deepEqual(merge(base, finished).folders.f1.done, ['new']);
  const first = drawMore(finished, one(answered, 5)[0], 'more-new', answered, RNOW + MIN);
  const firstDone = markTodayDone(first, 'f1', 'more-new', TODAY);
  const more = answer(answered, first.folders.f1.bundles['more-new']);
  const second = drawMore(firstDone, one(more, 5)[0], 'more-new', more, RNOW + 2 * MIN);
  const merged = merge(firstDone, second);
  assert.deepEqual(merged.folders.f1.bundles['more-new'], second.folders.f1.bundles['more-new']);
  assert.deepEqual(merged.folders.f1.done, ['new'], 'the new batch is not finished');
});

test('folders only one device knows are kept, and lists saved before the merge existed still merge', () => {
  const cards = [seen('a', 9), seen('b', 9, 5, { setId: 's2' })];
  const strip = (picks) => ({ ...picks, folders: Object.fromEntries(Object.entries(picks.folders).map(([key, { pickStamps, ...rest }]) => [key, rest])) });
  const one1 = refresh(undefined, todayGroups([folder('f1')], sets, cards.slice(0, 1)));
  const two = refresh(undefined, todayGroups([folder('f2')], sets, cards.slice(1)));
  assert.deepEqual(Object.keys(merge(one1, two).folders).sort(), ['f1', 'f2']);
  assert.ok(sameTodayPicks(merge(strip(one1), one1).folders.f1.bundles, one1.folders.f1.bundles));
});

test('a sync that ends after midnight never brings back the list of the day before', () => {
  const cards = [seen('a', 9), seen('b', 9)];
  const before = refresh(undefined, one(cards));
  const after = refresh(undefined, one(cards), RNOW + DAY);
  assert.equal(mergeTodayPicks(after, before), after);
  assert.equal(mergeTodayPicks(before, after), after);
  assert.equal(mergeTodayPicks(undefined, after), after);
});

test('any number of devices end up with the same list, whatever the order they sync in', () => {
  let state = 7;
  const int = (n) => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return (state >>> 8) % n; };
  const stamp = () => ({ rev: int(3), at: int(3) });
  const some = (names) => names.filter(() => int(2));
  const device = () => ({
    day: TODAY,
    folders: Object.fromEntries(some(['f1', 'f2']).map((key) => [key, {
      newPerDay: int(3), reviewPerDay: int(3),
      bundles: { new: some(['a', 'b']), choice: some(['c', 'd']), list: some(['e']), ...(int(2) && { 'more-new': ['f', ...some(['g'])] }) },
      done: some(['new', 'choice', 'list', 'more-new']),
      pickStamps: { new: stamp(), review: stamp(), 'more-new': stamp() },
    }])),
    results: Object.fromEntries(['a', ...some(['b', 'c'])].map((id) => [id, Boolean(int(2))])),
  });
  for (let i = 0; i < 2000; i++) {
    const [a, b, c] = [device(), device(), device()];
    const lists = [[a, b, c], [c, a, b], [b, c, a]].map((order) => order.reduce(mergeTodayPicks));
    for (const list of lists) assert.ok(sameTodayPicks(list, lists[0]), JSON.stringify([a, b, c]));
  }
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
  const { useTodayPicks } = h.load(path.join(h.root, 'hooks/useTodayPicks.ts'));
  return { ...h, ...storage, render: () => renderer.render(() => useTodayPicks()) };
}
// The hook picks against the real clock.
const known = (id, extra) => ({ ...seen(id, 0), memory: { ...seen(id, 0).memory, lastReview: Date.now() - 9 * DAY, due: Date.now() - DAY }, ...extra });
const signedIn = (extra = {}) => ({
  isAuthInitialized: true, isInitialSyncComplete: true, todayVersion: 0, flushPendingSync: async () => {}, user: { uid: 'u1' }, folders: [folder('f1')],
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

test('useScreenNow moves on with the day only for a screen that follows it', () => {
  const realNow = Date.now;
  let clock = new Date(2026, 11, 31, 23, 58).getTime();
  Date.now = () => clock;
  try {
    for (const follows of [true, false]) {
      clock = new Date(2026, 11, 31, 23, 58).getTime();
      const renderer = hookRenderer();
      const h = createHarness({}, new Map(), { react: renderer.react });
      const timers = new Set();
      Object.assign(h.context, { document: { addEventListener() {}, removeEventListener() {} },
        setInterval: fn => { timers.add(fn); return fn; }, clearInterval: fn => timers.delete(fn) });
      const { useScreenNow } = h.load(path.join(h.root, 'hooks/useScreenNow.ts'));
      const show = () => renderer.render(() => useScreenNow(follows));
      const first = show();
      clock += 60_000; timers.forEach(fn => fn());
      assert.equal(show(), first, 'the same day keeps its value');
      clock += 120_000; timers.forEach(fn => fn());
      assert.equal(show(), follows ? clock : first);
      renderer.cleanup();
      assert.equal(timers.size, 0);
    }
  } finally { Date.now = realNow; }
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
