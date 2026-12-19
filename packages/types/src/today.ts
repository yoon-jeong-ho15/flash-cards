import { effectiveMemory } from './memory.ts';
import type { Card, CardMemory } from './models.ts';

/** The shape shared by today's picks of any bundle kind. */
export interface BundlePicks<K extends string> {
  day: string;
  /** A kind is missing when the pick was saved before that kind existed. */
  bundles: Partial<Record<K, string[]>>;
  done: K[];
}

/** The device-local calendar day of `now`. */
export function localDay(now: number): string {
  const d = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const byId = (a: Pick<Card, 'id'>, b: Pick<Card, 'id'>) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Marks a bundle finished, but only for the day the session started on. */
export function markTodayDone<K extends string, P extends BundlePicks<K>>(picks: P, kind: K, day: string): P {
  if (picks.day !== day || picks.done.includes(kind)) return picks;
  return { ...picks, done: [...picks.done, kind] };
}

/** A bundle's card ids in study order, without cards deleted since they were picked. */
export function liveBundleIds<K extends string>(picks: BundlePicks<K>, kind: K, cards: Pick<Card, 'id'>[]): string[] {
  const existing = new Set(cards.map((card) => card.id));
  return (picks.bundles[kind] ?? []).filter((id) => existing.has(id));
}

/** Every card of the sets the given cards belong to: the distractor pool for a bundle quiz. */
export function bundlePool<T extends Pick<Card, 'id' | 'setId'>>(cards: T[], ids: string[]): T[] {
  const wanted = new Set(ids);
  const setIds = new Set(cards.filter((card) => wanted.has(card.id)).map((card) => card.setId));
  return cards.filter((card) => setIds.has(card.setId));
}

/** The day and cards one bundle session runs on. */
export interface TodaySessionIds {
  day: string;
  ids: string[];
}

/**
 * How far a bundle is today. A card counts as answered once any quiz recorded an answer for it on the pick's day,
 * so leaving a quiz halfway, or going on on another device, keeps the progress.
 */
export function todayProgress<K extends string>(
  picks: BundlePicks<K>,
  kind: K,
  cards: Pick<Card, 'id' | 'memory'>[]
): { total: number; left: number; done: boolean } {
  const total = liveBundleIds(picks, kind, cards).length;
  const left = picks.done.includes(kind) ? 0 : unansweredIds(picks, kind, cards).length;
  return { total, left, done: picks.done.includes(kind) || (total > 0 && left === 0) };
}

/** Old scores (no `memory`) never count: their date may be a stand-in, not a real answer. */
function unansweredIds<K extends string>(picks: BundlePicks<K>, kind: K, cards: Pick<Card, 'id' | 'memory'>[]): string[] {
  const answered = new Set(
    cards.filter((card) => card.memory && localDay(card.memory.lastReview) === picks.day).map((card) => card.id)
  );
  return liveBundleIds(picks, kind, cards).filter((id) => !answered.has(id));
}

/**
 * The cards and day a bundle screen runs on, fixed when the screen opens: the cards not answered yet today, or
 * every card again once the bundle is done. Deleted cards drop out.
 */
export function startTodaySession<K extends string>(
  picks: BundlePicks<K>,
  kind: K,
  cards: Pick<Card, 'id' | 'memory'>[]
): TodaySessionIds {
  const { done } = todayProgress(picks, kind, cards);
  return { day: picks.day, ids: done ? liveBundleIds(picks, kind, cards) : unansweredIds(picks, kind, cards) };
}

// ---- 오늘 복습할 카드 (FSRS due) ----

/** `weak`: cards often got wrong, reviewed on their own. */
export type ReviewBundleKind = 'choice' | 'list' | 'weak';

export const REVIEW_BUNDLES: readonly ReviewBundleKind[] = ['choice', 'list', 'weak'];
export const REVIEW_BUNDLE_LABEL: Record<ReviewBundleKind, string> = {
  choice: '4지선다 복습',
  list: '리스트 고르기 복습',
  weak: '오늘의 약점 복습',
};
/** A due card this stable (days) with list items is reviewed by picking from a list. */
export const LIST_REVIEW_MIN_STABILITY = 21;
/** A due card forgotten this many times is weak, until it is stable enough for a list review. */
export const WEAK_MIN_LAPSES = 2;
/** Most cards reviewed in one day, all review bundles together. The rest stay due and come first the next day. */
export const DAILY_REVIEW_LIMIT = 50;

/** Everything on the today tab: the review bundles, and a few cards that have never been quizzed. */
export type TodayBundleKind = ReviewBundleKind | 'new';
export const TODAY_BUNDLE_LABEL: Record<TodayBundleKind, string> = { ...REVIEW_BUNDLE_LABEL, new: '오늘의 새 카드' };
/** New cards suggested per day. */
export const DAILY_NEW_CARDS = 10;

export interface ReviewPicks extends BundlePicks<TodayBundleKind> {
  /** Device-local 'YYYY-MM-DD' the bundles were picked for. */
  day: string;
  /** Card ids per bundle; reviews are ordered by due date. `new` and `weak` are missing in picks saved before they existed. */
  bundles: Record<Exclude<ReviewBundleKind, 'weak'>, string[]> & { new?: string[]; weak?: string[] };
  /** Bundles finished today. */
  done: TodayBundleKind[];
}

export const isReviewBundleKind = (value: unknown): value is ReviewBundleKind =>
  typeof value === 'string' && (REVIEW_BUNDLES as readonly string[]).includes(value);
export const isTodayBundleKind = (value: unknown): value is TodayBundleKind => value === 'new' || isReviewBundleKind(value);

const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((id) => typeof id === 'string');

/** True for a well-formed saved pick; picks of the old bundle kinds fail. */
export function isReviewPicks(value: unknown): value is ReviewPicks {
  if (!value || typeof value !== 'object') return false;
  const { day, bundles, done } = value as Partial<ReviewPicks>;
  return typeof day === 'string' &&
    !!bundles && typeof bundles === 'object' && isIdList(bundles.choice) && isIdList(bundles.list) &&
    [bundles.new, bundles.weak].every((ids) => ids === undefined || isIdList(ids)) &&
    Array.isArray(done) && done.every(isTodayBundleKind);
}

/**
 * Picks the cards due before the end of today (next device-local midnight): weak cards first, then earliest due first.
 * Cards without memory are not reviewed; legacy-score cards count through their starting memory.
 * `only` limits which bundles are filled; `exclude` removes cards from every bundle;
 * `limit` caps the cards picked over all bundles.
 */
export function pickReviewBundles(
  cards: Card[],
  hasListItems: (card: Card) => boolean,
  now: number,
  only: readonly ReviewBundleKind[] = REVIEW_BUNDLES,
  exclude: Set<string> = new Set(),
  limit: number = DAILY_REVIEW_LIMIT
): Record<ReviewBundleKind, string[]> {
  const today = new Date(now);
  const endOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime();
  const due: { card: Card; memory: CardMemory; weak: boolean }[] = [];
  for (const card of cards) {
    if (exclude.has(card.id)) continue;
    const memory = effectiveMemory(card);
    if (!memory || memory.due >= endOfToday) continue;
    due.push({ card, memory, weak: memory.lapses >= WEAK_MIN_LAPSES && memory.stability < LIST_REVIEW_MIN_STABILITY });
  }
  due.sort((a, b) => Number(b.weak) - Number(a.weak) || a.memory.due - b.memory.due || byId(a.card, b.card));
  const result: Record<ReviewBundleKind, string[]> = { choice: [], list: [], weak: [] };
  let left = limit;
  for (const { card, memory, weak } of due) {
    if (left <= 0) break;
    const kind: ReviewBundleKind =
      weak ? 'weak' : memory.stability >= LIST_REVIEW_MIN_STABILITY && hasListItems(card) ? 'list' : 'choice';
    if (!only.includes(kind)) continue;
    result[kind].push(card.id);
    left--;
  }
  return result;
}

/** Well-spread 32-bit hash of a string (FNV-1a with a final mix). */
function hashOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Random cards that have no memory yet. The day seeds the draw, so every device with the same cards
 * suggests the same ones without syncing the pick.
 */
export function pickNewCards(cards: Card[], day: string, count: number = DAILY_NEW_CARDS): string[] {
  return cards
    .filter((card) => !effectiveMemory(card))
    .map((card) => ({ id: card.id, draw: hashOf(`${day}:${card.id}`) }))
    .sort((a, b) => a.draw - b.draw || byId(a, b))
    .slice(0, count)
    .map((card) => card.id);
}

/** Same-day reviews: only empty, unfinished bundles are filled, up to the daily limit. */
function refillReviews(
  saved: ReviewPicks,
  cards: Card[],
  hasListItems: (card: Card) => boolean,
  now: number
): ReviewPicks {
  const savedIds = REVIEW_BUNDLES.flatMap((kind) => saved.bundles[kind] ?? []);
  if (savedIds.length > DAILY_REVIEW_LIMIT && !REVIEW_BUNDLES.some((kind) => saved.done.includes(kind)))
    return { ...saved, bundles: { ...saved.bundles, ...pickReviewBundles(cards, hasListItems, now) } };
  const empty = REVIEW_BUNDLES.filter((kind) => !saved.bundles[kind]?.length && !saved.done.includes(kind));
  if (!empty.length) return saved;
  const filled = pickReviewBundles(cards, hasListItems, now, empty, new Set(savedIds), DAILY_REVIEW_LIMIT - savedIds.length);
  if (empty.every((kind) => filled[kind].length === 0)) return saved;
  const bundles = { ...saved.bundles };
  for (const kind of empty) bundles[kind] = filled[kind];
  return { ...saved, bundles };
}

/**
 * Today's picks: fresh on a new day; on the same day only empty, unfinished bundles are filled.
 * Reviews over the daily limit with no review bundle finished (saved before the limit existed) are picked again.
 * Returns `saved` itself when nothing changes, so callers can skip saving.
 */
export function refreshReviewPicks(
  saved: ReviewPicks | undefined,
  cards: Card[],
  hasListItems: (card: Card) => boolean,
  now: number
): ReviewPicks {
  const day = localDay(now);
  if (!saved || saved.day !== day)
    return { day, bundles: { ...pickReviewBundles(cards, hasListItems, now), new: pickNewCards(cards, day) }, done: [] };
  const next = refillReviews(saved, cards, hasListItems, now);
  if (next.bundles.new?.length || next.done.includes('new')) return next;
  const fresh = pickNewCards(cards, day);
  if (next.bundles.new && !fresh.length) return next;
  return { ...next, bundles: { ...next.bundles, new: fresh } };
}
