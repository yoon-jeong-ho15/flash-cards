import { localDay } from './day.ts';
import { effectiveMemory, gradeOf, recallProbability } from './memory.ts';
import type { Card, CardMemory, CardSet, Folder } from './models.ts';
import { QUIZ_MODE_LABEL, type QuizAnswer } from './quiz.ts';

// ---- daily amounts (a folder's settings) ----

export const DEFAULT_DAILY_NEW = 10;
export const DEFAULT_DAILY_REVIEW = 50;
export const MAX_DAILY_AMOUNT = 500;
/** Cards added by one press of "더 풀기". */
export const MORE_CARDS = 20;

export const isDailyAmount = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_DAILY_AMOUNT;

/** Reads a typed amount; null when it cannot be saved. */
export function parseDailyAmount(text: string): number | null {
  const trimmed = text.trim();
  return /^\d+$/.test(trimmed) && isDailyAmount(Number(trimmed)) ? Number(trimmed) : null;
}
export const DAILY_AMOUNT_ERROR = `0부터 ${MAX_DAILY_AMOUNT}까지의 숫자를 입력해 주세요.`;

// ---- one group of cards per folder ----

/** Key of the group of cards whose set is in no folder. */
export const NO_FOLDER = 'none';

export interface TodayGroup {
  /** The folder's id, or `NO_FOLDER`. */
  key: string;
  title: string;
  newPerDay: number;
  reviewPerDay: number;
  cards: Card[];
}

/** The library split by folder, in the given folder order; cards outside every folder come last. */
export function todayGroups(folders: Folder[], sets: Pick<CardSet, 'id' | 'folderId'>[], cards: Card[]): TodayGroup[] {
  const groups = new Map<string, TodayGroup>();
  for (const { id, title, dailyNew, dailyReview } of folders)
    groups.set(id, {
      key: id,
      title,
      newPerDay: isDailyAmount(dailyNew) ? dailyNew : DEFAULT_DAILY_NEW,
      reviewPerDay: isDailyAmount(dailyReview) ? dailyReview : DEFAULT_DAILY_REVIEW,
      cards: [],
    });
  const rest: TodayGroup = {
    key: NO_FOLDER, title: '폴더 없음', newPerDay: DEFAULT_DAILY_NEW, reviewPerDay: DEFAULT_DAILY_REVIEW, cards: [],
  };
  const folderOf = new Map(sets.map((set) => [set.id, set.folderId]));
  for (const card of cards) (groups.get(folderOf.get(card.setId) ?? NO_FOLDER) ?? rest).cards.push(card);
  return [...groups.values(), rest].filter((group) => group.cards.length > 0);
}

// ---- today's picks ----

/** `more-*`: the latest batch of extra cards the learner asked for. */
export type TodayBundleKind = 'choice' | 'list' | 'new' | 'more-review' | 'more-new';
export type MoreKind = 'more-review' | 'more-new';

export const TODAY_BUNDLE_LABEL: Record<TodayBundleKind, string> = {
  choice: `${QUIZ_MODE_LABEL.choice} 복습`,
  list: `${QUIZ_MODE_LABEL.list} 복습`,
  new: '오늘의 새 카드',
  'more-review': '추가 복습',
  'more-new': '추가 새 카드',
};
/** A card this stable (days) with list items is reviewed by picking from a list. */
export const LIST_REVIEW_MIN_STABILITY = 21;

/** The bundles picked together. */
export const PICK_BLOCKS = {
  new: ['new'],
  review: ['choice', 'list'],
  'more-review': ['more-review'],
  'more-new': ['more-new'],
} as const satisfies Record<string, readonly TodayBundleKind[]>;
export type PickBlock = keyof typeof PICK_BLOCKS;

/** When a block's cards were picked, which decides whose cards count when two devices picked their own. */
export interface PickStamp {
  /** How often the block was picked again on purpose that day. */
  rev: number;
  at: number;
}

/** One folder's cards for the day, in study order. */
export interface FolderPicks {
  /** The settings the cards were picked with. */
  newPerDay: number;
  reviewPerDay: number;
  bundles: Partial<Record<TodayBundleKind, string[]>>;
  /** Bundles finished today. */
  done: TodayBundleKind[];
  /** Missing in lists saved before devices shared them. */
  pickStamps?: Partial<Record<PickBlock, PickStamp>>;
}

export interface TodayPicks {
  /** Device-local 'YYYY-MM-DD' the cards were picked for. */
  day: string;
  /** By group key. */
  folders: Record<string, FolderPicks>;
  /** Whether each picked card's first answer that day was right; only for cards whose answer a device recorded. */
  results?: Record<string, boolean>;
}

/** The cards of a bundle answered on an earlier visit, by how that went. */
export interface AnsweredEarlier {
  right: string[];
  wrong: string[];
  /** Answered where the outcome was not recorded or has not arrived; only that they were answered is known. */
  unknown: string[];
}

/** The bundle a quiz screen runs on: the asked cards, in picked order. */
export interface TodaySource {
  bundle: TodayBundleKind;
  ids: string[];
  /** Set when the bundle was left halfway; the quiz counts on from it. */
  answeredEarlier?: AnsweredEarlier;
}

export const isTodayBundleKind = (value: unknown): value is TodayBundleKind =>
  typeof value === 'string' && Object.keys(TODAY_BUNDLE_LABEL).includes(value);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const isFolderPicks = (value: unknown): boolean =>
  isRecord(value) &&
  isDailyAmount(value.newPerDay) &&
  isDailyAmount(value.reviewPerDay) &&
  isRecord(value.bundles) &&
  Object.entries(value.bundles).every(
    ([kind, ids]) => isTodayBundleKind(kind) && Array.isArray(ids) && ids.every((id) => typeof id === 'string')
  ) &&
  Array.isArray(value.done) &&
  value.done.every(isTodayBundleKind) &&
  (value.pickStamps === undefined ||
    (isRecord(value.pickStamps) &&
      Object.values(value.pickStamps).every((stamp) => isRecord(stamp) && Number.isInteger(stamp.rev) && Number.isInteger(stamp.at))));

/** True for a well-formed saved pick; picks from before folders had their own fail. */
export const isTodayPicks = (value: unknown): value is TodayPicks =>
  isRecord(value) &&
  typeof value.day === 'string' &&
  isRecord(value.folders) &&
  Object.values(value.folders).every(isFolderPicks) &&
  (value.results === undefined ||
    (isRecord(value.results) && Object.values(value.results).every((right) => typeof right === 'boolean')));

const byId = (a: Pick<Card, 'id'>, b: Pick<Card, 'id'>) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Old scores (no `memory`) never count: their date may be a stand-in, not a real answer. */
const answeredOn = (card: Pick<Card, 'memory'>, day: string): boolean =>
  card.memory !== undefined && localDay(card.memory.lastReview) === day;

// ---- picking ----

/**
 * Cards quizzed before but not answered today, the least likely to be recalled now first. Overdue cards come
 * first by themselves, and the next to be forgotten follow them.
 */
export function reviewOrder(cards: Card[], now: number): { card: Card; memory: CardMemory }[] {
  const today = localDay(now);
  const candidates: { card: Card; memory: CardMemory; recall: number }[] = [];
  for (const card of cards) {
    const memory = effectiveMemory(card);
    if (memory && !answeredOn(card, today)) candidates.push({ card, memory, recall: recallProbability(memory, now) ?? 0 });
  }
  return candidates.sort((a, b) => a.recall - b.recall || byId(a.card, b.card));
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
export function pickNewCards(cards: Card[], day: string, count: number): string[] {
  return cards
    .filter((card) => !effectiveMemory(card))
    .map((card) => ({ id: card.id, draw: hashOf(`${day}:${card.id}`) }))
    .sort((a, b) => a.draw - b.draw || byId(a, b))
    .slice(0, count)
    .map((card) => card.id);
}

const without = (cards: Card[], ids: Set<string>): Card[] => (ids.size ? cards.filter((card) => !ids.has(card.id)) : cards);

function pickReviews(
  cards: Card[],
  hasListItems: (card: Card) => boolean,
  now: number,
  count: number
): { choice: string[]; list: string[] } {
  const picked: { choice: string[]; list: string[] } = { choice: [], list: [] };
  for (const { card, memory } of reviewOrder(cards, now).slice(0, count))
    picked[memory.stability >= LIST_REVIEW_MIN_STABILITY && hasListItems(card) ? 'list' : 'choice'].push(card.id);
  return picked;
}

/** Every card id picked today, except in the given bundles of one group: those about to be picked again. */
const pickedIds = (folders: Record<string, FolderPicks>, group?: string, kinds: readonly TodayBundleKind[] = []): Set<string> =>
  new Set(
    Object.entries(folders).flatMap(([key, { bundles }]) =>
      Object.entries(bundles).flatMap(([kind, ids]) =>
        key === group && kinds.includes(kind as TodayBundleKind) ? [] : ids
      )
    )
  );

/** The stamps after `block` was picked again. */
const stampedAgain = (folder: FolderPicks, block: PickBlock, now: number): FolderPicks['pickStamps'] => ({
  ...folder.pickStamps,
  [block]: { rev: (folder.pickStamps?.[block]?.rev ?? 0) + 1, at: now },
});

/**
 * One folder's picks on a day that has some already. A block the learner started stays as it is. Otherwise it is
 * picked again when its setting changed or while it is empty.
 */
function refreshFolder(
  saved: FolderPicks | undefined,
  group: TodayGroup,
  isAnswered: (id: string) => boolean,
  now: number,
  pickNew: () => string[],
  pickReview: () => { choice: string[]; list: string[] }
): FolderPicks {
  const { newPerDay, reviewPerDay } = group;
  if (!saved) {
    const first: PickStamp = { rev: 0, at: now };
    return { newPerDay, reviewPerDay, bundles: { ...pickReview(), new: pickNew() }, done: [], pickStamps: { new: first, review: first } };
  }
  const canPick = (block: PickBlock, changed: boolean) => {
    const kinds: readonly TodayBundleKind[] = PICK_BLOCKS[block];
    const ids = kinds.flatMap((kind) => saved.bundles[kind] ?? []);
    return !kinds.some((kind) => saved.done.includes(kind)) && !ids.some(isAnswered) && (changed || ids.length === 0);
  };
  let next = saved;
  if (canPick('new', saved.newPerDay !== newPerDay)) {
    const ids = pickNew();
    if (ids.length || saved.newPerDay !== newPerDay)
      next = { ...next, newPerDay, bundles: { ...next.bundles, new: ids }, pickStamps: stampedAgain(next, 'new', now) };
  }
  if (canPick('review', saved.reviewPerDay !== reviewPerDay)) {
    const picked = pickReview();
    if (picked.choice.length || picked.list.length || saved.reviewPerDay !== reviewPerDay)
      next = { ...next, reviewPerDay, bundles: { ...next.bundles, ...picked }, pickStamps: stampedAgain(next, 'review', now) };
  }
  return next;
}

/**
 * Today's picks for every group: fresh on a new day; on the same day only blocks that are empty or whose setting
 * changed, and that are not started, are picked again.
 * Returns `saved` itself when nothing changes, so callers can skip saving.
 */
export function refreshTodayPicks(
  saved: TodayPicks | undefined,
  groups: TodayGroup[],
  hasListItems: (card: Card) => boolean,
  now: number
): TodayPicks {
  const day = localDay(now);
  const current: TodayPicks = saved?.day === day ? saved : { day, folders: {} };
  const answered = new Set(
    groups.flatMap((group) => group.cards.filter((card) => answeredOn(card, day)).map((card) => card.id))
  );
  const folders = { ...current.folders };
  let changed = current !== saved;
  for (const group of groups) {
    // A card stays in the block it was picked for, even when it moves to another folder or its answer from another
    // device arrives later.
    const free = (block: PickBlock) => without(group.cards, pickedIds(folders, group.key, PICK_BLOCKS[block]));
    const before = folders[group.key];
    const next = refreshFolder(
      before, group, (id) => answered.has(id), now,
      () => pickNewCards(free('new'), day, group.newPerDay),
      () => pickReviews(free('review'), hasListItems, now, group.reviewPerDay)
    );
    if (next === before) continue;
    folders[group.key] = next;
    changed = true;
  }
  return changed ? { ...current, folders } : current;
}

// ---- running a bundle ----

/** A bundle's card ids in study order, without cards deleted since they were picked. */
export function liveBundleIds(picks: TodayPicks, key: string, kind: TodayBundleKind, cards: Pick<Card, 'id'>[]): string[] {
  const existing = new Set(cards.map((card) => card.id));
  return (picks.folders[key]?.bundles[kind] ?? []).filter((id) => existing.has(id));
}

function unansweredIds(picks: TodayPicks, key: string, kind: TodayBundleKind, cards: Pick<Card, 'id' | 'memory'>[]): string[] {
  const answered = new Set(cards.filter((card) => answeredOn(card, picks.day)).map((card) => card.id));
  return liveBundleIds(picks, key, kind, cards).filter((id) => !answered.has(id));
}

/**
 * How far a bundle is today. A card counts as answered once any quiz recorded an answer for it on the pick's day,
 * so leaving a quiz halfway, or going on on another device, keeps the progress.
 */
export function todayProgress(
  picks: TodayPicks,
  key: string,
  kind: TodayBundleKind,
  cards: Pick<Card, 'id' | 'memory'>[]
): { total: number; left: number; done: boolean } {
  const total = liveBundleIds(picks, key, kind, cards).length;
  const finished = picks.folders[key]?.done.includes(kind) ?? false;
  const left = finished ? 0 : unansweredIds(picks, key, kind, cards).length;
  return { total, left, done: finished || (total > 0 && left === 0) };
}

/** The day and cards one bundle session runs on. */
export interface TodaySessionIds {
  day: string;
  ids: string[];
  /** The bundle's cards left out of `ids` because they are answered; unset when every card is asked. */
  answeredEarlier?: AnsweredEarlier;
}

/**
 * The cards and day a bundle screen runs on, fixed when the screen opens: the cards not answered yet today, or
 * every card again once the bundle is done. Deleted cards drop out.
 */
export function startTodaySession(
  picks: TodayPicks,
  key: string,
  kind: TodayBundleKind,
  cards: Pick<Card, 'id' | 'memory'>[]
): TodaySessionIds {
  const { done } = todayProgress(picks, key, kind, cards);
  const all = liveBundleIds(picks, key, kind, cards);
  const left = unansweredIds(picks, key, kind, cards);
  if (done || left.length === all.length) return { day: picks.day, ids: all };
  const asked = new Set(left);
  const answeredEarlier: AnsweredEarlier = { right: [], wrong: [], unknown: [] };
  for (const id of all) {
    if (asked.has(id)) continue;
    const right = picks.results?.[id];
    answeredEarlier[right === undefined ? 'unknown' : right ? 'right' : 'wrong'].push(id);
  }
  return { day: picks.day, ids: left, answeredEarlier };
}

/**
 * Keeps whether a picked card was answered right, so a bundle left halfway can count on. `card` is the card before
 * the answer: only its first answer of the day counts, as on the quiz screen. Returns `picks` itself when nothing is kept.
 */
export function recordTodayResult(
  picks: TodayPicks,
  card: Pick<Card, 'id' | 'memory'>,
  answer: QuizAnswer,
  now: number
): TodayPicks {
  if (picks.day !== localDay(now) || answeredOn(card, picks.day) || !pickedIds(picks.folders).has(card.id)) return picks;
  return { ...picks, results: { ...picks.results, [card.id]: gradeOf(answer) === 'good' } };
}

/** Marks a bundle finished, but only for the day the session started on. */
export function markTodayDone(picks: TodayPicks, key: string, kind: TodayBundleKind, day: string): TodayPicks {
  const folder = picks.folders[key];
  if (picks.day !== day || !folder || folder.done.includes(kind)) return picks;
  return { ...picks, folders: { ...picks.folders, [key]: { ...folder, done: [...folder.done, kind] } } };
}

/** Every card of the sets the given cards belong to: the distractor pool for a bundle quiz. */
export function bundlePool<T extends Pick<Card, 'id' | 'setId'>>(cards: T[], ids: string[]): T[] {
  const wanted = new Set(ids);
  const setIds = new Set(cards.filter((card) => wanted.has(card.id)).map((card) => card.setId));
  return cards.filter((card) => setIds.has(card.setId));
}

// ---- 더 풀기 ----

/** The next extra cards of a group; cards picked or answered today are left out. */
export function nextMoreIds(picks: TodayPicks, group: TodayGroup, kind: MoreKind, now: number): string[] {
  const free = without(group.cards, pickedIds(picks.folders));
  if (kind === 'more-new') return pickNewCards(free, picks.day, MORE_CARDS);
  return reviewOrder(free, now).slice(0, MORE_CARDS).map(({ card }) => card.id);
}

/**
 * Picks the next extra cards. An unfinished batch is kept, so a second press never skips cards.
 * Returns null when there is nothing to add, or when the picks are of another day.
 */
export function drawMore(
  picks: TodayPicks,
  group: TodayGroup,
  kind: MoreKind,
  cards: Pick<Card, 'id' | 'memory'>[],
  now: number
): TodayPicks | null {
  const folder = picks.folders[group.key];
  if (!folder || picks.day !== localDay(now)) return null;
  if (todayProgress(picks, group.key, kind, cards).left > 0) return picks;
  const ids = nextMoreIds(picks, group, kind, now);
  if (!ids.length) return null;
  const next = {
    ...folder,
    bundles: { ...folder.bundles, [kind]: ids },
    done: folder.done.filter((item) => item !== kind),
    pickStamps: stampedAgain(folder, kind, now),
  };
  return { ...picks, folders: { ...picks.folders, [group.key]: next } };
}
