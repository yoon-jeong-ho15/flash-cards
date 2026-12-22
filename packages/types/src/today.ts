import { addDays, dayTime, localDay } from './day.ts';
import {
  BACKLOG_RESUME,
  DAILY_NEW_CARDS,
  SLOW_NEW_CARDS,
  isPickRule,
  isSprint,
  type ExamPlan,
  type PickRule,
} from './examPlan.ts';
import { effectiveMemory, recallProbability } from './memory.ts';
import type { Card, CardMemory } from './models.ts';

/** The shape shared by today's picks of any bundle kind. */
export interface BundlePicks<K extends string> {
  day: string;
  /** A kind is missing when the pick was saved before that kind existed. */
  bundles: Partial<Record<K, string[]>>;
  done: K[];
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
export const DAILY_REVIEW_LIMIT = 100;

/** Everything on the today tab: the review bundles, and a few cards that have never been quizzed. */
export type TodayBundleKind = ReviewBundleKind | 'new';
export const TODAY_BUNDLE_LABEL: Record<TodayBundleKind, string> = { ...REVIEW_BUNDLE_LABEL, new: '오늘의 새 카드' };

/** The bundle a quiz screen runs on: the asked cards, in picked order. */
export interface TodaySource {
  bundle: TodayBundleKind;
  ids: string[];
}

export interface ReviewPicks extends BundlePicks<TodayBundleKind> {
  /** Device-local 'YYYY-MM-DD' the bundles were picked for. */
  day: string;
  /** Card ids per bundle; reviews are ordered by due date. `new` and `weak` are missing in picks saved before they existed. */
  bundles: Record<Exclude<ReviewBundleKind, 'weak'>, string[]> & { new?: string[]; weak?: string[] };
  /** Bundles finished today. */
  done: TodayBundleKind[];
  /** How the day was picked; missing in picks saved before exam plans, which were normal days. */
  rule?: PickRule;
}

export const isReviewBundleKind = (value: unknown): value is ReviewBundleKind =>
  typeof value === 'string' && (REVIEW_BUNDLES as readonly string[]).includes(value);
export const isTodayBundleKind = (value: unknown): value is TodayBundleKind => value === 'new' || isReviewBundleKind(value);

const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((id) => typeof id === 'string');

/** True for a well-formed saved pick; picks of the old bundle kinds fail. */
export function isReviewPicks(value: unknown): value is ReviewPicks {
  if (!value || typeof value !== 'object') return false;
  const { day, bundles, done, rule } = value as Partial<ReviewPicks>;
  return typeof day === 'string' &&
    !!bundles && typeof bundles === 'object' && isIdList(bundles.choice) && isIdList(bundles.list) &&
    [bundles.new, bundles.weak].every((ids) => ids === undefined || isIdList(ids)) &&
    Array.isArray(done) && done.every(isTodayBundleKind) &&
    (rule === undefined || isPickRule(rule));
}

const endOfDay = (day: string): number => dayTime(addDays(day, 1));

const isWeak = (memory: CardMemory): boolean =>
  memory.lapses >= WEAK_MIN_LAPSES && memory.stability < LIST_REVIEW_MIN_STABILITY;

/** Sorts cards into review bundles in the given order: the first `limit` cards whose bundle is in `only`. */
function fillReviewBundles(
  ordered: { card: Card; memory: CardMemory }[],
  hasListItems: (card: Card) => boolean,
  only: readonly ReviewBundleKind[],
  limit: number
): Record<ReviewBundleKind, string[]> {
  const result: Record<ReviewBundleKind, string[]> = { choice: [], list: [], weak: [] };
  let left = limit;
  for (const { card, memory } of ordered) {
    if (left <= 0) break;
    const kind: ReviewBundleKind =
      isWeak(memory) ? 'weak' : memory.stability >= LIST_REVIEW_MIN_STABILITY && hasListItems(card) ? 'list' : 'choice';
    if (!only.includes(kind)) continue;
    result[kind].push(card.id);
    left--;
  }
  return result;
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
  const end = endOfDay(localDay(now));
  const due: { card: Card; memory: CardMemory; weak: boolean }[] = [];
  for (const card of cards) {
    if (exclude.has(card.id)) continue;
    const memory = effectiveMemory(card);
    if (!memory || memory.due >= end) continue;
    due.push({ card, memory, weak: isWeak(memory) });
  }
  due.sort((a, b) => Number(b.weak) - Number(a.weak) || a.memory.due - b.memory.due || byId(a.card, b.card));
  return fillReviewBundles(due, hasListItems, only, limit);
}

/** The hour (device-local) of the exam day that a sprint predicts recall for. */
const EXAM_HOUR = 9;

/**
 * Picks the cards least likely to be recalled at the exam, whether or not they are due.
 * Cards without memory and cards already answered today are left out.
 */
export function pickSprintBundles(
  cards: Card[],
  hasListItems: (card: Card) => boolean,
  now: number,
  examDate: string,
  only: readonly ReviewBundleKind[] = REVIEW_BUNDLES,
  exclude: Set<string> = new Set(),
  limit: number = DAILY_REVIEW_LIMIT
): Record<ReviewBundleKind, string[]> {
  const today = localDay(now);
  const exam = Math.max(now, dayTime(examDate, EXAM_HOUR));
  const candidates: { card: Card; memory: CardMemory; recall: number }[] = [];
  for (const card of cards) {
    if (exclude.has(card.id) || (card.memory && localDay(card.memory.lastReview) === today)) continue;
    const memory = effectiveMemory(card);
    if (memory) candidates.push({ card, memory, recall: recallProbability(memory, exam) ?? 0 });
  }
  candidates.sort((a, b) => a.recall - b.recall || byId(a.card, b.card));
  return fillReviewBundles(candidates, hasListItems, only, limit);
}

/** Cards due by the end of the picks' day that did not fit in its review bundles. */
export function reviewBacklog(cards: Card[], picks: ReviewPicks): number {
  const picked = new Set(REVIEW_BUNDLES.flatMap((kind) => picks.bundles[kind] ?? []));
  const end = endOfDay(picks.day);
  return cards.filter((card) => {
    const memory = effectiveMemory(card);
    return memory !== undefined && memory.due < end && !picked.has(card.id);
  }).length;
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
  const exam = saved.rule?.sprintExam;
  const rest = [empty, new Set(savedIds), DAILY_REVIEW_LIMIT - savedIds.length] as const;
  const filled = exam
    ? pickSprintBundles(cards, hasListItems, now, exam, ...rest)
    : pickReviewBundles(cards, hasListItems, now, ...rest);
  if (empty.every((kind) => filled[kind].length === 0)) return saved;
  const bundles = { ...saved.bundles };
  for (const kind of empty) bundles[kind] = filled[kind];
  return { ...saved, bundles };
}

/** A new day's picks, following the plan as it is now. */
function pickDay(cards: Card[], hasListItems: (card: Card) => boolean, now: number, plan: ExamPlan): ReviewPicks {
  const day = localDay(now);
  if (plan.examDate && isSprint(plan, day)) {
    const reviews = pickSprintBundles(cards, hasListItems, now, plan.examDate);
    return { day, bundles: { ...reviews, new: [] }, done: [], rule: { newCards: 0, sprintExam: plan.examDate } };
  }
  const picks: ReviewPicks = { day, bundles: pickReviewBundles(cards, hasListItems, now), done: [] };
  const resumed = plan.slowNew === true && reviewBacklog(cards, picks) <= BACKLOG_RESUME;
  const newCards = plan.slowNew && !resumed ? SLOW_NEW_CARDS : DAILY_NEW_CARDS;
  return {
    ...picks,
    bundles: { ...picks.bundles, new: pickNewCards(cards, day, newCards) },
    rule: { newCards, ...(resumed && { resumed }) },
  };
}

/**
 * Today's picks: fresh on a new day; on the same day only empty, unfinished bundles are filled.
 * Reviews over the daily limit with no review bundle finished (saved before the limit existed) are picked again.
 * `plan` only shapes a new day: the same day keeps the rule it was picked with.
 * Returns `saved` itself when nothing changes, so callers can skip saving.
 */
export function refreshReviewPicks(
  saved: ReviewPicks | undefined,
  cards: Card[],
  hasListItems: (card: Card) => boolean,
  now: number,
  plan: ExamPlan = {}
): ReviewPicks {
  const day = localDay(now);
  if (!saved || saved.day !== day) return pickDay(cards, hasListItems, now, plan);
  const next = refillReviews(saved, cards, hasListItems, now);
  if (next.bundles.new?.length || next.done.includes('new')) return next;
  const fresh = pickNewCards(cards, day, saved.rule?.newCards);
  if (next.bundles.new && !fresh.length) return next;
  return { ...next, bundles: { ...next.bundles, new: fresh } };
}
