import { dateChrono, defineScheduler, Rating, State, type Grade } from 'ts-fsrs';
import {
  schedulerDesiredRetentionMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerScheduledDaysMiddleware,
} from 'ts-fsrs/middlewares';
import { FSRS6Model, FSRS6_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-6';

// 사용자 프로필 모델
export interface UserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

/** FSRS memory state of one card. Stored as the Firestore field `memory` with exactly these keys. */
export interface CardMemory {
  stability: number;   // days; >0
  difficulty: number;  // 1-10
  due: number;         // ms
  lastReview: number;  // ms
  reps: number;        // integer >= 0
  lapses: number;      // integer >= 0
}

// 카드 모델
export interface Card {
  id: string;
  setId: string;
  userId?: string;
  order?: number;             // 정렬 순서 (0부터 시작하는 인덱스)
  termRichText: string;       // 앞면 (Tiptap HTML 또는 텍스트)
  definitionRichText: string; // 뒷면 (Tiptap HTML 또는 텍스트)
  frontImageUrl?: string;     // 앞면 첨부 이미지 (URL 또는 Base64)
  backImageUrl?: string;      // 뒷면 첨부 이미지 (URL 또는 Base64)
  imageUrl?: string;          // 기존 첨부 이미지 (하위 호환용 뒷면 이미지)
  familiarity?: number;       // 친숙도 점수 0-100 (없으면 미평가)
  familiarityAt?: number;     // 퀴즈에서 마지막으로 답한 시각(ms). 점수가 그대로여도 답하면 갱신된다.
  memory?: CardMemory;        // FSRS 기억 상태. 없으면 새 카드(옛 점수만 있으면 effectiveMemory가 시작 상태로 바꾼다).
  /** Opaque version of the last confirmed cloud content. Legacy cards omit it. */
  contentVersion?: string;
}

// 학습 세트 모델
export interface CardSet {
  id: string;
  folderId?: string | null;   // 속한 폴더 ID (없으면 루트)
  userId?: string;
  title: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
}

// 폴더 모델 (세트의 모음)
export interface Folder {
  id: string;
  userId?: string;
  title: string;
  description?: string;
  /** Key of a muted preset color, see the mobile folderStyle presets. */
  color?: string;
  /** Key of a preset icon. */
  icon?: string;
  createdAt: number;
  /** When the folder was archived (ms). Archived folders and their sets stay out of the library and today's study. */
  archivedAt?: number;
}

/** The folders, sets and cards outside archived folders. Returns the given arrays untouched when nothing is archived. */
export function activeLibrary<
  F extends Pick<Folder, 'id' | 'archivedAt'>,
  S extends Pick<CardSet, 'id' | 'folderId'>,
  C extends Pick<Card, 'setId'>,
>(folders: F[], sets: S[], cards: C[]): { folders: F[]; sets: S[]; cards: C[] } {
  const archived = new Set(folders.filter((folder) => folder.archivedAt).map((folder) => folder.id));
  if (!archived.size) return { folders, sets, cards };
  const hiddenSets = new Set(sets.filter((set) => set.folderId && archived.has(set.folderId)).map((set) => set.id));
  return {
    folders: folders.filter((folder) => !archived.has(folder.id)),
    sets: hiddenSets.size ? sets.filter((set) => !hiddenSets.has(set.id)) : sets,
    cards: hiddenSets.size ? cards.filter((card) => !hiddenSets.has(card.setId)) : cards,
  };
}

// UI 뷰 모드
export type ViewMode =
  | { type: 'dashboard' }
  | { type: 'all-folders' }
  | { type: 'all-sets' }
  | { type: 'folder'; folderId: string }
  | { type: 'set'; setId: string; focusCardId?: string }
  | { type: 'edit-set'; setId?: string; folderId?: string; focusCardId?: string } // setId가 없으면 신규 생성
  | { type: 'study'; setId: string; onlyDifficult?: boolean; shuffle?: boolean }
  | { type: 'quiz'; setId: string; mode?: QuizMode }
  | { type: 'today-study'; bundle: TodayBundleKind }
  | { type: 'today-quiz'; bundle: TodayBundleKind; mode?: QuizMode };

/** 'choice': pick the front from its back among four. 'list': see the front, pick every '-' item of its back. */
export type QuizMode = 'choice' | 'list';

// 세트 정렬 옵션
export type SetSortOption = 'name-asc' | 'name-desc' | 'date-desc' | 'date-asc';

// 학습 통계 결과 모델
export interface StudyResultStats {
  setTitle: string;
  totalCards: number;
  roundCount: number;
  difficultCardsCount: number;
  masteredCount: number;
}

/** Result of a single Firestore operation within a larger sync pass. */
export type SyncWriteResult =
  | { key: string; outcome: 'written'; contentVersion?: string }
  | { key: string; outcome: 'missing' | 'not-sent' }
  | { key: string; outcome: 'conflict'; serverCard: Card };
export type RecordSyncWrites = (results: SyncWriteResult[]) => Promise<void>;

export interface MissingCardSyncInput {
  sameRevision: boolean;
  currentLearnedOnly: boolean;
}

export type MissingCardSyncDecision = 'remove' | 'preserve-copy';

/**
 * Decides whether a remotely missing card should be removed locally or preserved as a new unsent copy.
 * `currentLearnedOnly` keeps its historical name: it now means the card is queued as a progress-only
 * (familiarity) write.
 */
export function decideMissingCardSync({
  sameRevision,
  currentLearnedOnly,
}: MissingCardSyncInput): MissingCardSyncDecision {
  return sameRevision || currentLearnedOnly ? 'remove' : 'preserve-copy';
}

export interface CardLearnedFollowUpInput {
  sameRevision: boolean;
  sentLearnedOnly: boolean;
  currentLearnedOnly: boolean;
  sentRevision?: number;
  sentContentRevision?: number;
  currentRevision?: number;
  currentContentRevision?: number;
}

/**
 * Decides whether a card changed during a confirmed body write only needs a progress-only follow-up
 * (familiarity/familiarityAt), not another full write. The name and the `*LearnedOnly` inputs keep
 * their historical wording so stored queues and callers stay compatible.
 */
export function shouldPromoteCardToLearnedOnly({
  sameRevision,
  sentLearnedOnly,
  currentLearnedOnly,
  sentRevision,
  sentContentRevision,
  currentRevision,
  currentContentRevision,
}: CardLearnedFollowUpInput): boolean {
  if (sameRevision || sentLearnedOnly || currentLearnedOnly) return false;
  const sentContent = sentContentRevision ?? sentRevision;
  const currentContent = currentContentRevision ?? currentRevision;
  return sentContent !== undefined && currentContent === sentContent;
}

// ---- 객관식 테스트 (뜻 보고 앞면 고르기) ----

/** One multiple-choice question: show the card's back, pick its front among `choiceIds`. */
export interface QuizQuestion {
  cardId: string;
  choiceIds: string[];
}

export interface QuizOptions {
  /** Choices per question, the answer included. Fewer when the set has fewer distinct fronts. */
  choiceCount?: number;
  random?: () => number;
  /** Ask only these cards (e.g. a retry of wrong answers). Distractors still come from every card. */
  onlyIds?: string[];
}

export const QUIZ_CHOICE_COUNT = 4;

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** A quiz needs at least two cards whose fronts look different, or every question would be a giveaway. */
export function canBuildQuiz<T extends { id: string }>(cards: T[], frontKey: (card: T) => string): boolean {
  return new Set(cards.map(frontKey)).size >= 2;
}

/** Above this, a wrong choice is a near-duplicate of the answer ("check in" vs "check-in"): a last resort only. */
export const QUIZ_TOO_SIMILAR = 0.9;

/**
 * Letters and digits of a front key's visible text (what precedes the NUL separator), so "check in" and
 * "check-in" compare as equal. Keys without a separator (no text, no image) have none.
 */
const keyText = (key: string) => {
  const at = key.indexOf('\u0000');
  return at < 0 ? '' : key.slice(0, at).replace(/[^\p{L}\p{N}]/gu, '');
};

/** Two-character pieces of the text; padded so one-character fronts still have some. */
function bigrams(text: string): Set<string> {
  const padded = ` ${text} `;
  const grams = new Set<string>();
  for (let i = 0; i < padded.length - 1; i++) grams.add(padded.slice(i, i + 2));
  return grams;
}

/** 0–1: how alike two fronts read, by length and by the pieces of text they share. Empty text scores 0. */
export function frontSimilarity(a: string, b: string, gramsA = bigrams(a), gramsB = bigrams(b)): number {
  if (!a || !b) return 0;
  const length = Math.min(a.length, b.length) / Math.max(a.length, b.length);
  let shared = 0;
  for (const gram of gramsA) if (gramsB.has(gram)) shared++;
  const union = gramsA.size + gramsB.size - shared;
  return 0.4 * length + 0.6 * (union ? shared / union : 0);
}

/**
 * Builds a shuffled multiple-choice quiz. Wrong choices are other cards from the same pool whose
 * front (as given by `frontKey`) differs from the answer and from each other, so no two choices look alike.
 * Fronts that read like the answer (similar length and letters) are preferred: drawn from the closest few,
 * weighted by similarity, so the same question does not always come with the same wrong choices.
 *
 * `frontKey` returns the normalized visible text, a NUL, then anything else that tells fronts apart (an image URL).
 */
export function buildQuiz<T extends { id: string }>(
  cards: T[],
  frontKey: (card: T) => string,
  { choiceCount = QUIZ_CHOICE_COUNT, random = Math.random, onlyIds }: QuizOptions = {}
): QuizQuestion[] {
  const need = choiceCount - 1;
  const keys = new Map(cards.map((card) => [card.id, frontKey(card)]));
  // One candidate per distinct front, picked at random among cards that look the same.
  const fronts = new Map<string, { id: string; text: string; grams: Set<string> }>();
  for (const card of shuffle(cards, random)) {
    const key = keys.get(card.id)!;
    if (fronts.has(key)) continue;
    const text = keyText(key);
    fronts.set(key, { id: card.id, text, grams: bigrams(text) });
  }
  const asked = onlyIds ? new Set(onlyIds) : null;
  const questions: QuizQuestion[] = [];
  for (const card of shuffle(asked ? cards.filter((c) => asked.has(c.id)) : cards, random)) {
    const answerKey = keys.get(card.id)!;
    const answer = fronts.get(answerKey)!;
    const scored = shuffle([...fronts].filter(([key]) => key !== answerKey), random).map(([, front]) => {
      const score = frontSimilarity(answer.text, front.text, answer.grams, front.grams);
      // Near-duplicates go last: used only when nothing else is left.
      return { id: front.id, rank: score >= QUIZ_TOO_SIMILAR ? -1 : score };
    });
    // Ties keep the shuffled order, so an image-only answer gets random choices.
    scored.sort((a, b) => b.rank - a.rank);
    const closest = scored.filter((d) => d.rank >= 0).slice(0, need * 2);
    // Weighted draw without replacement (Efraimidis–Spirakis): closer fronts are likelier, equals stay random.
    const distractors = closest
      .map((d) => ({ ...d, draw: random() ** (1 / (d.rank + 0.05)) }))
      .sort((a, b) => b.draw - a.draw)
      .slice(0, need)
      .map((d) => d.id);
    // Too few ordinary fronts: fill with the near-duplicates, which `scored` keeps last.
    for (const d of scored.slice(closest.length)) if (distractors.length < need) distractors.push(d.id);
    if (!distractors.length) continue;
    questions.push({ cardId: card.id, choiceIds: shuffle([card.id, ...distractors], random) });
  }
  return questions;
}

/** Drops questions and choices whose cards were deleted mid-quiz; a question left with one choice is dropped. */
export function reconcileQuiz(questions: QuizQuestion[], existingIds: Set<string>): QuizQuestion[] {
  return questions
    .filter((q) => existingIds.has(q.cardId))
    .map((q) => ({ ...q, choiceIds: q.choiceIds.filter((id) => existingIds.has(id)) }))
    .filter((q) => q.choiceIds.length > 1);
}

// ---- 항목 고르기 테스트 (앞면 보고 뒷면 '-' 항목 모두 고르기) ----

/** A line that starts a list item: a dash or a bullet, then the item. */
const LIST_MARKER = /^[-–—•·▪*]\s*/;

/**
 * The visible lines of rich text: paragraphs, line breaks, headings and list items each start a new one.
 * List items come out as "- item", so an editor's bullet list counts the same as typed dashes.
 * `toText` turns an HTML fragment into its visible text (the app's own HTML decoder).
 */
export function richTextLines(html: string, toText: (fragment: string) => string): string[] {
  return html
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>|<\/(?:p|div|li|h[1-6]|blockquote)>/gi, '\n')
    .split('\n')
    .map((line) => toText(line).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** Compares items by their letters and digits only, so "경합성 있음" and "경합성있음." are the same item. */
const itemKey = (text: string) => text.toLocaleLowerCase('ko-KR').replace(/[^\p{L}\p{N}]/gu, '');

/** A numbered line ("1. item", "2) item") also starts a list item. */
const NUMBER_MARKER = /^\d+[.)]\s+/;

/**
 * The items of a back's list. A line is marked when it starts with a dash or bullet, or with a number ("1. ", "2) ")
 * and an item follows the marker. If any line is marked, only the marked lines are items (the others are headings or notes);
 * otherwise every line is an item. Markers are removed. Separators like "---" and repeats count for nothing or once.
 */
export function listItems(lines: string[]): string[] {
  const parsed = lines.map((line) => {
    const marker = LIST_MARKER.exec(line) ?? NUMBER_MARKER.exec(line);
    const text = (marker ? line.slice(marker[0].length) : line).trim();
    const key = itemKey(text);
    return { text, key, marked: Boolean(marker) && key !== '' };
  });
  const anyMarked = parsed.some((line) => line.marked);
  const seen = new Set<string>();
  const items: string[] = [];
  for (const { text, key, marked } of parsed) {
    if (anyMarked && !marked) continue;
    // "---" separators and repeated items are not choices.
    if (!key || seen.has(key)) continue;
    seen.add(key);
    items.push(text);
  }
  return items;
}

/** One question: show the card's front with how many items its back lists, and pick all of them among `choices`. */
export interface ListQuizQuestion {
  cardId: string;
  choices: { text: string; correct: boolean }[];
}

/** Choices shown per question, the answers included; more when a back lists so many items that few wrong ones would be left. */
export const LIST_QUIZ_CHOICE_COUNT = 15;
/** Below this many wrong items a question would give itself away, so it is not asked. */
export const LIST_QUIZ_MIN_DISTRACTORS = 2;

const listDistractorCount = (answers: number, choiceCount: number) =>
  Math.max(choiceCount - answers, Math.ceil(answers / 2), 3);

export interface ListQuizSource<T> {
  /** The card's back as list items (see `listItems`). */
  items: (card: T) => string[];
  /** As for `buildQuiz`: normalized front text, a NUL, then an image URL. */
  frontKey: (card: T) => string;
}

/** Cheap check for the button: some card lists items, and other cards list enough different ones to mix in. */
export function canBuildListQuiz<T>(cards: T[], items: (card: T) => string[]): boolean {
  const lists = cards.map((card) => new Set(items(card).map(itemKey)));
  const all = new Set(lists.flatMap((keys) => [...keys]));
  return lists.some((keys) => keys.size > 0 && all.size - keys.size >= LIST_QUIZ_MIN_DISTRACTORS);
}

/**
 * Builds a shuffled "pick every item" quiz. Each card whose back lists items is asked once; its items are mixed
 * with items from other cards' backs, about `choiceCount` in all. Wrong items that read like the answers, or come
 * from a card whose front reads like this one, are preferred (weighted draw from the closest, as in `buildQuiz`).
 * Items that read the same as an answer are never offered as wrong; near-duplicates only as a last resort.
 */
export function buildListQuiz<T extends { id: string }>(
  cards: T[],
  { items, frontKey }: ListQuizSource<T>,
  { choiceCount = LIST_QUIZ_CHOICE_COUNT, random = Math.random, onlyIds }: QuizOptions = {}
): ListQuizQuestion[] {
  const lists = new Map(cards.map((card) => [card.id, items(card)]));
  const fronts = new Map(cards.map((card) => {
    const text = keyText(frontKey(card));
    return [card.id, { text, grams: bigrams(text) }];
  }));
  // Every distinct item once, credited to a random card among those that list it.
  const pool = new Map<string, { text: string; key: string; grams: Set<string>; cardId: string }>();
  for (const card of shuffle(cards, random))
    for (const text of lists.get(card.id)!) {
      const key = itemKey(text);
      if (!pool.has(key)) pool.set(key, { text, key, grams: bigrams(key), cardId: card.id });
    }
  const asked = onlyIds ? new Set(onlyIds) : null;
  const questions: ListQuizQuestion[] = [];
  for (const card of shuffle(asked ? cards.filter((c) => asked.has(c.id)) : cards, random)) {
    const answers = lists.get(card.id)!;
    if (!answers.length) continue;
    const answerKeys = answers.map(itemKey);
    const answerGrams = answerKeys.map(bigrams);
    const taken = new Set(answerKeys);
    const front = fronts.get(card.id)!;
    const need = listDistractorCount(answers.length, choiceCount);
    const scored = shuffle([...pool.values()].filter((item) => !taken.has(item.key)), random).map((item) => {
      let alike = 0;
      answerKeys.forEach((key, i) => {
        alike = Math.max(alike, frontSimilarity(key, item.key, answerGrams[i], item.grams));
      });
      const source = fronts.get(item.cardId)!;
      const sibling = frontSimilarity(front.text, source.text, front.grams, source.grams);
      return { text: item.text, rank: alike >= QUIZ_TOO_SIMILAR ? -1 : 0.75 * alike + 0.25 * sibling };
    });
    scored.sort((a, b) => b.rank - a.rank);
    const closest = scored.filter((d) => d.rank >= 0).slice(0, need * 2);
    // Squared weights: with many wrong items to fill, the similar ones should clearly win, not just slightly.
    const distractors = closest
      .map((d) => ({ ...d, draw: random() ** (1 / (d.rank + 0.05) ** 2) }))
      .sort((a, b) => b.draw - a.draw)
      .slice(0, need)
      .map((d) => d.text);
    for (const d of scored.slice(closest.length)) if (distractors.length < need) distractors.push(d.text);
    if (distractors.length < LIST_QUIZ_MIN_DISTRACTORS) continue;
    questions.push({
      cardId: card.id,
      choices: shuffle(
        [...answers.map((text) => ({ text, correct: true })), ...distractors.map((text) => ({ text, correct: false }))],
        random
      ),
    });
  }
  return questions;
}

/** How many items the question asks for: the "(4)" next to the front. */
export const listAnswerCount = (question: ListQuizQuestion) => question.choices.filter((c) => c.correct).length;

/** Right only when the picked choices are exactly the answers. */
export function isListAnswerCorrect(question: ListQuizQuestion, picked: number[]): boolean {
  const set = new Set(picked);
  return set.size === listAnswerCount(question) && [...set].every((i) => question.choices[i]?.correct);
}

/** Drops questions whose cards were deleted mid-quiz. The choices are text and stay as they were asked. */
export const reconcileListQuiz = (questions: ListQuizQuestion[], existingIds: Set<string>) =>
  questions.filter((q) => existingIds.has(q.cardId));

// ---- 카드 친숙도 점수 ----

export const FAMILIARITY_LEARNING = 40;
export const FAMILIARITY_FAMILIAR = 75;
/** Highest score four-choice answers alone can reach on a card that lists items. */
export const CHOICE_QUIZ_CEILING = 80;
/** Score given to a legacy `learned: true` card that has no score. */
export const LEGACY_LEARNED_FAMILIARITY = 75;

export type FamiliarityEvent =
  | { kind: 'choice'; correct: boolean }
  | { kind: 'list'; hits: number; total: number };

export type FamiliarityLevel = 'unrated' | 'unfamiliar' | 'learning' | 'familiar';

/** New score after one quiz answer. Unrated counts as 0; always an integer within 0-100. */
export function applyFamiliarity(
  score: number | undefined,
  event: FamiliarityEvent,
  hasListItems: boolean,
): number {
  const s = score ?? 0;
  let gain: number | undefined;
  let ceiling = 100;
  let loss = 0;
  if (event.kind === 'list') {
    if (event.total > 0 && event.hits >= event.total) {
      gain = 0.35;
    } else {
      loss = 0.2 * (1 - (event.total > 0 ? event.hits / event.total : 0));
    }
  } else if (event.correct) {
    gain = 0.2;
    ceiling = hasListItems ? CHOICE_QUIZ_CEILING : 100;
  } else {
    loss = 0.4;
  }
  if (gain !== undefined) {
    if (s >= ceiling) return s;
    const next = Math.round(s + gain * (ceiling - s));
    return Math.min(ceiling, Math.max(s + 1, next));
  }
  if (s <= 0) return 0;
  return Math.max(0, Math.min(s - 1, Math.round(s - loss * s)));
}

/** Stage of a score; undefined means never rated. */
export function familiarityLevel(score: number | undefined): FamiliarityLevel {
  if (score === undefined) return 'unrated';
  if (score < FAMILIARITY_LEARNING) return 'unfamiliar';
  if (score < FAMILIARITY_FAMILIAR) return 'learning';
  return 'familiar';
}

/** Rounded mean score of the cards, unrated ones counting as 0. Empty gives 0. */
export function averageFamiliarity(cards: Pick<Card, 'familiarity'>[]): number {
  if (cards.length === 0) return 0;
  return Math.round(cards.reduce((sum, c) => sum + (c.familiarity ?? 0), 0) / cards.length);
}

/** Per-set card count, familiar-card count and rounded average score. */
export type SetTally = { total: number; familiar: number; average: number };

export const EMPTY_SET_TALLY: SetTally = { total: 0, familiar: 0, average: 0 };

/** Tallies cards by set id; a set with no cards has no entry (use EMPTY_SET_TALLY). */
export function tallyBySet(cards: Pick<Card, 'setId' | 'familiarity'>[]): Map<string, SetTally> {
  const sums = new Map<string, { total: number; familiar: number; sum: number }>();
  for (const card of cards) {
    const entry = sums.get(card.setId) ?? { total: 0, familiar: 0, sum: 0 };
    entry.total++;
    entry.sum += card.familiarity ?? 0;
    if (familiarityLevel(card.familiarity) === 'familiar') entry.familiar++;
    sums.set(card.setId, entry);
  }
  const result = new Map<string, SetTally>();
  for (const [id, { total, familiar, sum }] of sums) result.set(id, { total, familiar, average: Math.round(sum / total) });
  return result;
}

/** Color role for a score: red unfamiliar, yellow learning, green familiar, neutral unrated. */
export type FamiliarityTone = 'neutral' | 'red' | 'yellow' | 'green';

export function familiarityTone(score: number | undefined): FamiliarityTone {
  const level = familiarityLevel(score);
  if (level === 'unfamiliar') return 'red';
  if (level === 'learning') return 'yellow';
  if (level === 'familiar') return 'green';
  return 'neutral';
}

/** The level filters offered for sets and cards. */
export type SetLevelFilter = 'unfamiliar' | 'learning' | 'familiar';

/** True when one card's score is in the level; unrated cards count as unfamiliar. */
export function cardMatchesLevel(score: number | undefined, filter: SetLevelFilter): boolean {
  const level = familiarityLevel(score);
  return filter === 'unfamiliar' ? level === 'unfamiliar' || level === 'unrated' : level === filter;
}

/** True when a set's average level matches the filter; a set with no cards matches no level. */
export function matchesSetLevel(cards: Pick<Card, 'familiarity'>[], filter: SetLevelFilter): boolean {
  if (!cards.length) return false;
  return cardMatchesLevel(averageFamiliarity(cards), filter);
}

/** Cards not yet at the familiar level, unrated ones included. */
export function unfamiliarCount(cards: Pick<Card, 'familiarity'>[]): number {
  return cards.filter((card) => familiarityLevel(card.familiarity) !== 'familiar').length;
}

/**
 * "익숙하지 않은 카드만 학습" only changes anything when the set has both familiar and
 * not-yet-familiar cards; otherwise it would study all cards or none.
 */
export function canStudyUnfamiliarOnly(cards: Pick<Card, 'familiarity'>[]): boolean {
  const unfamiliar = unfamiliarCount(cards);
  return unfamiliar > 0 && unfamiliar < cards.length;
}

/** Reads stored progress, falling back to the legacy `learned` flag. Invalid values are dropped. */
export function familiarityFromLegacy(data: {
  familiarity?: unknown;
  familiarityAt?: unknown;
  learned?: unknown;
}): Pick<Card, 'familiarity' | 'familiarityAt'> {
  const out: Pick<Card, 'familiarity' | 'familiarityAt'> = {};
  const f = data.familiarity;
  if (typeof f === 'number' && Number.isInteger(f) && f >= 0 && f <= 100) out.familiarity = f;
  const at = data.familiarityAt;
  if (typeof at === 'number' && Number.isInteger(at)) out.familiarityAt = at;
  if (out.familiarity === undefined && out.familiarityAt === undefined && data.learned === true) {
    out.familiarity = LEGACY_LEARNED_FAMILIARITY;
  }
  return out;
}

/** The score event for a list quiz answer: correct picks against the number of answers. */
export function listQuizEvent(question: ListQuizQuestion, picked: number[]): FamiliarityEvent {
  const hits = [...new Set(picked)].filter((i) => question.choices[i]?.correct).length;
  return { kind: 'list', hits, total: listAnswerCount(question) };
}

/**
 * Records that a card was answered on this quiz screen. True only for the card's first answer,
 * so retry rounds and "전체 다시 풀기" never score the same card again while the screen is open.
 */
export function claimFirstAnswer(scored: Set<string>, cardId: string): boolean {
  if (scored.has(cardId)) return false;
  scored.add(cardId);
  return true;
}

/** Card fields left out when comparing content: changing them is not an edit. */
export const PROGRESS_FIELDS = ['familiarity', 'familiarityAt', 'learned', 'memory'] as const;

const sameMemory = (a: CardMemory | undefined, b: CardMemory | undefined): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.stability === b.stability &&
    a.difficulty === b.difficulty &&
    a.due === b.due &&
    a.lastReview === b.lastReview &&
    a.reps === b.reps &&
    a.lapses === b.lapses);

/** True when both cards have the same score, score time and memory. */
export const sameProgress = (a: Card, b: Card): boolean =>
  a.familiarity === b.familiarity && a.familiarityAt === b.familiarityAt && sameMemory(a.memory, b.memory);

// ---- FSRS 기억 상태 ----

const DAY_MS = 86400000;

export type ReviewGrade = 'again' | 'hard' | 'good';

/** Grade of one quiz answer: choice right = good, wrong = again; list all = good, half or more = hard, else again. */
export function gradeOf(event: FamiliarityEvent): ReviewGrade {
  if (event.kind === 'choice') return event.correct ? 'good' : 'again';
  if (event.total > 0 && event.hits >= event.total) return 'good';
  if (event.total > 0 && event.hits / event.total >= 0.5) return 'hard';
  return 'again';
}

// FSRS-6, target recall 0.9, no fuzz, no minute-level learning steps, intervals capped at 100 years.
const scheduler = defineScheduler({ model: FSRS6Model, chrono: dateChrono })
  .use(schedulerDesiredRetentionMiddleware)
  .use(schedulerMaximumIntervalMiddleware)
  .use(schedulerScheduledDaysMiddleware)
  .create({
    config: {
      weights: FSRS6_DEFAULT_WEIGHTS,
      enableShortTerm: false,
      numRelearningSteps: 0,
      desiredRetention: 0.9,
      maximumInterval: 36500,
    },
  });

const RATINGS: Record<ReviewGrade, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
};

const libraryCardOf = (memory: CardMemory) => ({
  stability: memory.stability,
  difficulty: memory.difficulty,
  state: State.Review,
  scheduleStatus: 'review' as const,
  dueAt: new Date(memory.due),
  lastReviewAt: new Date(memory.lastReview),
  scheduledDays: Math.max(0, Math.round((memory.due - memory.lastReview) / DAY_MS)),
});

/** Memory after one answer at `now`. A card without memory starts fresh. */
export function reviewMemory(memory: CardMemory | undefined, grade: ReviewGrade, now: number): CardMemory {
  const at = new Date(now);
  const card = memory ? libraryCardOf(memory) : scheduler.newCard({ now: at });
  const next = scheduler.review({ card, grade: RATINGS[grade], now: at }).card;
  return {
    stability: next.stability,
    difficulty: next.difficulty,
    due: Math.round(next.dueAt.getTime()),
    lastReview: now,
    reps: (memory?.reps ?? 0) + 1,
    lapses: (memory?.lapses ?? 0) + (memory && grade === 'again' ? 1 : 0),
  };
}

/** Chance (0-1) the card is recalled at `now`; undefined for a card without memory. */
export function recallProbability(memory: CardMemory | undefined, now: number): number | undefined {
  if (!memory) return undefined;
  const elapsedDays = Math.max(0, (now - memory.lastReview) / DAY_MS);
  return scheduler.model.forgettingCurve(libraryCardOf(memory), elapsedDays);
}

/** Fixed time for legacy scores that have no answer time, so every device derives the same memory. */
export const LEGACY_MEMORY_EPOCH = Date.UTC(2026, 11, 18);

/** Starting memory for a legacy score: >=75 -> 21 days, 40-74 -> 7, below 40 -> 1. No score -> undefined. */
export function memoryFromLegacy(card: Pick<Card, 'familiarity' | 'familiarityAt'>): CardMemory | undefined {
  const score = card.familiarity;
  if (typeof score !== 'number' || !Number.isFinite(score)) return undefined;
  const stability = score >= 75 ? 21 : score >= 40 ? 7 : 1;
  const lastReview =
    typeof card.familiarityAt === 'number' && Number.isInteger(card.familiarityAt)
      ? card.familiarityAt
      : LEGACY_MEMORY_EPOCH;
  return { stability, difficulty: 5, due: lastReview + stability * DAY_MS, lastReview, reps: 1, lapses: 0 };
}

/** Stored memory if the card has one, else the starting memory of its legacy score. Never written back. */
export function effectiveMemory(
  card: Pick<Card, 'memory' | 'familiarity' | 'familiarityAt'>,
): CardMemory | undefined {
  return card.memory ?? memoryFromLegacy(card);
}

/** Validates a memory read from the server or local storage; anything malformed becomes undefined. */
export function memoryFromStored(value: unknown): CardMemory | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  const { stability, difficulty, due, lastReview, reps, lapses } = v;
  const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
  if (typeof stability !== 'number' || !Number.isFinite(stability) || stability <= 0) return undefined;
  if (typeof difficulty !== 'number' || !(difficulty >= 1 && difficulty <= 10)) return undefined;
  if (!isInt(due) || !isInt(lastReview)) return undefined;
  if (!isInt(reps) || reps < 0 || !isInt(lapses) || lapses < 0) return undefined;
  return { stability, difficulty, due, lastReview, reps, lapses };
}

// ---- 기억 확률 표시 단계 ----

export type RecallLevel = 'new' | 'forgetting' | 'fading' | 'remembered';

export const RECALL_LEVEL_LABEL: Record<RecallLevel, string> = {
  new: '새 카드',
  forgetting: '잊어 가는 중',
  fading: '흐려지는 중',
  remembered: '잘 기억함',
};

export const RECALL_REMEMBERED = 0.9;
export const RECALL_FADING = 0.75;

export type MemoryCard = Pick<Card, 'memory' | 'familiarity' | 'familiarityAt'>;

/** Recall chance (0-1) of a card at `now`, legacy scores included; undefined for a new card. */
export function recallOf(card: MemoryCard, now: number): number | undefined {
  return recallProbability(effectiveMemory(card), now);
}

/** Recall chance as a rounded whole percent. */
export function recallPercent(card: MemoryCard, now: number): number | undefined {
  const r = recallOf(card, now);
  return r === undefined ? undefined : Math.round(r * 100);
}

function levelOfRecall(r: number | undefined): RecallLevel {
  if (r === undefined) return 'new';
  if (r >= RECALL_REMEMBERED) return 'remembered';
  if (r >= RECALL_FADING) return 'fading';
  return 'forgetting';
}

/** Display level from the unrounded recall chance. */
export function recallLevel(card: MemoryCard, now: number): RecallLevel {
  return levelOfRecall(recallOf(card, now));
}

export function recallTone(level: RecallLevel): FamiliarityTone {
  if (level === 'forgetting') return 'red';
  if (level === 'fading') return 'yellow';
  if (level === 'remembered') return 'green';
  return 'neutral';
}

/** The level filters offered for sets and cards. */
export type RecallFilter = Exclude<RecallLevel, 'new'>;

export function cardMatchesRecall(card: MemoryCard, filter: RecallFilter, now: number): boolean {
  return recallLevel(card, now) === filter;
}

/** True when the set's average recall is in the level; empty and all-new sets match nothing. */
export function setMatchesRecall(cards: MemoryCard[], filter: RecallFilter, now: number): boolean {
  const { average } = recallTally(cards, now);
  return average !== undefined && levelOfRecall(average / 100) === filter;
}

/** Cards not at the remembered level, new ones included. */
export function notRememberedCount(cards: MemoryCard[], now: number): number {
  return cards.filter((card) => recallLevel(card, now) !== 'remembered').length;
}

/** "Not remembered only" only changes anything when the set has both kinds of cards. */
export function canStudyNotRememberedOnly(cards: MemoryCard[], now: number): boolean {
  const n = notRememberedCount(cards, now);
  return n > 0 && n < cards.length;
}

/** `average` is 0-100, unrounded, over cards with memory only; undefined when there are none. */
export interface RecallTally {
  total: number;
  newCount: number;
  remembered: number;
  average: number | undefined;
}

export const EMPTY_RECALL_TALLY: RecallTally = { total: 0, newCount: 0, remembered: 0, average: undefined };

export function recallTally(cards: MemoryCard[], now: number): RecallTally {
  let newCount = 0;
  let remembered = 0;
  let sum = 0;
  let rated = 0;
  for (const card of cards) {
    const r = recallOf(card, now);
    if (r === undefined) {
      newCount++;
      continue;
    }
    rated++;
    sum += r * 100;
    if (r >= RECALL_REMEMBERED) remembered++;
  }
  return { total: cards.length, newCount, remembered, average: rated ? sum / rated : undefined };
}

/** Tallies cards by set id; a set with no cards has no entry (use EMPTY_RECALL_TALLY). */
export function tallyRecallBySet(cards: (MemoryCard & Pick<Card, 'setId'>)[], now: number): Map<string, RecallTally> {
  const groups = new Map<string, MemoryCard[]>();
  for (const card of cards) {
    const group = groups.get(card.setId);
    if (group) group.push(card);
    else groups.set(card.setId, [card]);
  }
  const result = new Map<string, RecallTally>();
  for (const [id, group] of groups) result.set(id, recallTally(group, now));
  return result;
}

// ---- 오늘의 학습 묶음 ----

export type TodayBundleKind = 'weak' | 'stale' | 'new' | 'polish';

/** Display order on the today tab. */
export const TODAY_BUNDLES: readonly TodayBundleKind[] = ['weak', 'stale', 'new', 'polish'];
/** Pick order: 70–74 point cards go to `weak` first, and `polish` is filled before `stale` takes the rest. */
const TODAY_PICK_ORDER: readonly TodayBundleKind[] = ['weak', 'polish', 'stale', 'new'];
export const TODAY_BUNDLE_SIZE: Record<TodayBundleKind, number> = { weak: 10, stale: 10, new: 10, polish: 5 };
export const TODAY_BUNDLE_LABEL: Record<TodayBundleKind, string> = {
  weak: '약한 카드',
  stale: '오래 안 본 카드',
  new: '새 카드',
  polish: '100점까지 한 걸음',
};
export const TODAY_BUNDLE_METHOD: Record<TodayBundleKind, string> = {
  weak: '학습 → 4지선다',
  stale: '4지선다',
  new: '학습 → 4지선다',
  polish: '리스트 고르기',
};
/** A rated card counts as not seen for a while once its last answer is this old. */
export const TODAY_STALE_MS = 3 * 24 * 60 * 60 * 1000;
export const TODAY_POLISH_MIN = 70;

export interface TodayPicks {
  /** Device-local 'YYYY-MM-DD' the bundles were picked for. */
  day: string;
  /** Card ids per bundle, in study order. */
  bundles: Record<TodayBundleKind, string[]>;
  /** Bundles finished today. */
  done: TodayBundleKind[];
}

/** The shape shared by today's picks of any bundle kind. */
export interface BundlePicks<K extends string> {
  day: string;
  bundles: Record<K, string[]>;
  done: K[];
}

export const isTodayBundleKind = (value: unknown): value is TodayBundleKind =>
  typeof value === 'string' && (TODAY_BUNDLES as readonly string[]).includes(value);

/** The device-local calendar day of `now`. */
export function localDay(now: number): string {
  const d = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const byId = (a: Pick<Card, 'id'>, b: Pick<Card, 'id'>) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const answeredAt = (card: Card) => card.familiarityAt ?? 0;

/**
 * Picks today's bundles from every card. Bundles are filled in pick order and never share a card.
 * `only` limits which bundles are filled (others come back empty); `exclude` removes cards from every bundle.
 */
export function pickTodayBundles(
  cards: Card[],
  sets: Pick<CardSet, 'id' | 'createdAt'>[],
  hasListItems: (card: Card) => boolean,
  now: number,
  only: readonly TodayBundleKind[] = TODAY_BUNDLES,
  exclude: Set<string> = new Set()
): Record<TodayBundleKind, string[]> {
  const taken = new Set(exclude);
  const setCreated = new Map(sets.map((set) => [set.id, set.createdAt]));
  const rated = (card: Card) => card.familiarity !== undefined;
  const rules: Record<TodayBundleKind, { keep: (card: Card) => boolean; order: (a: Card, b: Card) => number }> = {
    weak: {
      keep: (c) => rated(c) && familiarityLevel(c.familiarity) !== 'familiar',
      order: (a, b) => a.familiarity! - b.familiarity! || answeredAt(a) - answeredAt(b) || byId(a, b),
    },
    polish: {
      keep: (c) => rated(c) && c.familiarity! >= TODAY_POLISH_MIN && c.familiarity! < 100 && hasListItems(c),
      order: (a, b) => b.familiarity! - a.familiarity! || answeredAt(a) - answeredAt(b) || byId(a, b),
    },
    stale: {
      keep: (c) => rated(c) && now - answeredAt(c) >= TODAY_STALE_MS,
      order: (a, b) => answeredAt(a) - answeredAt(b) || byId(a, b),
    },
    new: {
      keep: (c) => !rated(c),
      order: (a, b) =>
        (setCreated.get(b.setId) ?? 0) - (setCreated.get(a.setId) ?? 0) ||
        (a.setId < b.setId ? -1 : a.setId > b.setId ? 1 : 0) ||
        (a.order ?? 0) - (b.order ?? 0) ||
        byId(a, b),
    },
  };
  const result: Record<TodayBundleKind, string[]> = { weak: [], stale: [], new: [], polish: [] };
  for (const kind of TODAY_PICK_ORDER) {
    if (!only.includes(kind)) continue;
    const { keep, order } = rules[kind];
    const picked = cards.filter((c) => !taken.has(c.id) && keep(c)).sort(order).slice(0, TODAY_BUNDLE_SIZE[kind]);
    for (const c of picked) taken.add(c.id);
    result[kind] = picked.map((c) => c.id);
  }
  return result;
}

/**
 * Today's picks: fresh on a new day; on the same day only empty, unfinished bundles are filled.
 * Returns `saved` itself when nothing changes, so callers can skip saving.
 */
export function refreshTodayPicks(
  saved: TodayPicks | undefined,
  cards: Card[],
  sets: Pick<CardSet, 'id' | 'createdAt'>[],
  hasListItems: (card: Card) => boolean,
  now: number
): TodayPicks {
  const day = localDay(now);
  if (!saved || saved.day !== day) return { day, bundles: pickTodayBundles(cards, sets, hasListItems, now), done: [] };
  const empty = TODAY_BUNDLES.filter((kind) => saved.bundles[kind].length === 0 && !saved.done.includes(kind));
  if (!empty.length) return saved;
  const exclude = new Set(TODAY_BUNDLES.flatMap((kind) => saved.bundles[kind]));
  const filled = pickTodayBundles(cards, sets, hasListItems, now, empty, exclude);
  if (empty.every((kind) => filled[kind].length === 0)) return saved;
  const bundles = { ...saved.bundles };
  for (const kind of empty) bundles[kind] = filled[kind];
  return { ...saved, bundles };
}

/** Marks a bundle finished, but only for the day the session started on. */
export function markTodayDone<K extends string, P extends BundlePicks<K>>(picks: P, kind: K, day: string): P {
  if (picks.day !== day || picks.done.includes(kind)) return picks;
  return { ...picks, done: [...picks.done, kind] };
}

/** A bundle's card ids in study order, without cards deleted since they were picked. */
export function liveBundleIds<K extends string>(picks: BundlePicks<K>, kind: K, cards: Pick<Card, 'id'>[]): string[] {
  const existing = new Set(cards.map((card) => card.id));
  return picks.bundles[kind].filter((id) => existing.has(id));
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
 * The cards and day a bundle screen runs on: those carried from the bundle's study step when given
 * (so a quiz after midnight still asks the cards just studied), else today's pick. Deleted cards drop out.
 */
export function startTodaySession<K extends string>(
  picks: BundlePicks<K>,
  kind: K,
  cards: Pick<Card, 'id'>[],
  carried?: TodaySessionIds
): TodaySessionIds {
  if (!carried) return { day: picks.day, ids: liveBundleIds(picks, kind, cards) };
  const existing = new Set(cards.map((card) => card.id));
  return { day: carried.day, ids: carried.ids.filter((id) => existing.has(id)) };
}

// ---- 오늘 복습할 카드 (FSRS due) ----

export type ReviewBundleKind = 'choice' | 'list';

/** Display order on the today tab. */
export const REVIEW_BUNDLES: readonly ReviewBundleKind[] = ['choice', 'list'];
export const REVIEW_BUNDLE_LABEL: Record<ReviewBundleKind, string> = {
  choice: '4지선다 복습',
  list: '리스트 고르기 복습',
};
/** A due card this stable (days) with list items is reviewed by picking from a list. */
export const LIST_REVIEW_MIN_STABILITY = 21;

export interface ReviewPicks extends BundlePicks<ReviewBundleKind> {
  /** Device-local 'YYYY-MM-DD' the bundles were picked for. */
  day: string;
  /** Card ids per bundle, ordered by due date. */
  bundles: Record<ReviewBundleKind, string[]>;
  /** Bundles finished today. */
  done: ReviewBundleKind[];
}

export const isReviewBundleKind = (value: unknown): value is ReviewBundleKind =>
  typeof value === 'string' && (REVIEW_BUNDLES as readonly string[]).includes(value);

/**
 * Picks the cards due before the end of today (next device-local midnight), earliest due first.
 * Cards without memory are not reviewed; legacy-score cards count through their starting memory.
 * `only` limits which bundles are filled; `exclude` removes cards from every bundle.
 */
export function pickReviewBundles(
  cards: Card[],
  hasListItems: (card: Card) => boolean,
  now: number,
  only: readonly ReviewBundleKind[] = REVIEW_BUNDLES,
  exclude: Set<string> = new Set()
): Record<ReviewBundleKind, string[]> {
  const today = new Date(now);
  const endOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime();
  const due: { card: Card; memory: CardMemory }[] = [];
  for (const card of cards) {
    if (exclude.has(card.id)) continue;
    const memory = effectiveMemory(card);
    if (memory && memory.due < endOfToday) due.push({ card, memory });
  }
  due.sort((a, b) => a.memory.due - b.memory.due || byId(a.card, b.card));
  const result: Record<ReviewBundleKind, string[]> = { choice: [], list: [] };
  for (const { card, memory } of due) {
    const kind: ReviewBundleKind =
      memory.stability >= LIST_REVIEW_MIN_STABILITY && hasListItems(card) ? 'list' : 'choice';
    if (only.includes(kind)) result[kind].push(card.id);
  }
  return result;
}

/**
 * Today's review picks: fresh on a new day; on the same day only empty, unfinished bundles are filled.
 * Returns `saved` itself when nothing changes, so callers can skip saving.
 */
export function refreshReviewPicks(
  saved: ReviewPicks | undefined,
  cards: Card[],
  hasListItems: (card: Card) => boolean,
  now: number
): ReviewPicks {
  const day = localDay(now);
  if (!saved || saved.day !== day) return { day, bundles: pickReviewBundles(cards, hasListItems, now), done: [] };
  const empty = REVIEW_BUNDLES.filter((kind) => saved.bundles[kind].length === 0 && !saved.done.includes(kind));
  if (!empty.length) return saved;
  const exclude = new Set(REVIEW_BUNDLES.flatMap((kind) => saved.bundles[kind]));
  const filled = pickReviewBundles(cards, hasListItems, now, empty, exclude);
  if (empty.every((kind) => filled[kind].length === 0)) return saved;
  const bundles = { ...saved.bundles };
  for (const kind of empty) bundles[kind] = filled[kind];
  return { ...saved, bundles };
}
