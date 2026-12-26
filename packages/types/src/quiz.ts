import { shuffled } from './shuffle.ts';

/** 'choice': pick the front from its back among four. 'list': see the front, pick every '-' item of its back. */
export type QuizMode = 'choice' | 'list';
/** The name of each kind of quiz wherever it is offered. */
export const QUIZ_MODE_LABEL: Record<QuizMode, string> = { choice: '4지선다', list: '항목 모두 고르기' };

/** What the learner answered: the choice was right or wrong, or how many of a list's items were picked. */
export type QuizAnswer =
  | { kind: 'choice'; correct: boolean }
  | { kind: 'list'; hits: number; total: number };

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

export interface ChoiceQuizOptions<T> extends QuizOptions {
  /** The visible lines of a card's back. Cards whose back holds every line shown would also be right, so they are not offered. */
  backLines?: (card: T) => string[];
}

export const QUIZ_CHOICE_COUNT = 4;

/** How far building a quiz has come, for a screen that shows it. */
export interface QuizBuildProgress {
  made: number;
  /** Questions to make; 0 while that is not known yet. */
  total: number;
}

/** Runs a stepwise build to its end at once. */
function finishBuild<Q>(steps: Generator<QuizBuildProgress, Q[]>): Q[] {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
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
 * Finds the other fronts that would also be right: those of cards whose back holds every line of the given card's back.
 * `backs` has each card's back as item keys.
 */
function alsoRight(keys: Map<string, string>, backs: Map<string, Set<string>>) {
  const byLine = new Map<string, string[]>();
  for (const [id, lines] of backs) for (const line of lines) byLine.set(line, [...(byLine.get(line) ?? []), id]);
  return (card: { id: string }): Set<string> => {
    const [first, ...rest] = backs.get(card.id)!;
    const holders = first === undefined ? [] : byLine.get(first)!;
    return new Set(holders.filter((id) => rest.every((line) => backs.get(id)!.has(line))).map((id) => keys.get(id)!));
  };
}

/**
 * Builds a shuffled multiple-choice quiz. Wrong choices are other cards from the same pool whose
 * front (as given by `frontKey`) differs from the answer and from each other, so no two choices look alike.
 * Fronts that read like the answer (similar length and letters) are preferred: drawn from the closest few,
 * weighted by similarity, so the same question does not always come with the same wrong choices.
 *
 * With `backLines`, fronts that would also be right are left out, even if fewer choices remain; they come back only
 * when a question would have no wrong choice at all.
 *
 * `frontKey` returns the normalized visible text, a NUL, then anything else that tells fronts apart (an image URL).
 */
export const buildQuiz = <T extends { id: string }>(
  cards: T[],
  frontKey: (card: T) => string,
  options?: ChoiceQuizOptions<T>
): QuizQuestion[] => finishBuild(buildQuizSteps(cards, frontKey, options));

/**
 * `buildQuiz` in small steps, so a screen can stay responsive while a large quiz is made. Reading a card and making
 * a question are one step each.
 */
export function* buildQuizSteps<T extends { id: string }>(
  cards: T[],
  frontKey: (card: T) => string,
  { choiceCount = QUIZ_CHOICE_COUNT, random = Math.random, onlyIds, backLines }: ChoiceQuizOptions<T> = {}
): Generator<QuizBuildProgress, QuizQuestion[]> {
  const need = choiceCount - 1;
  const asked = onlyIds ? new Set(onlyIds) : null;
  const askedCards = asked ? cards.filter((card) => asked.has(card.id)) : cards;
  const total = askedCards.length;
  const keys = new Map<string, string>();
  for (const card of cards) {
    keys.set(card.id, frontKey(card));
    yield { made: 0, total };
  }
  // One candidate per distinct front, picked at random among cards that look the same.
  const fronts = new Map<string, { id: string; text: string; grams: Set<string> }>();
  for (const card of shuffled(cards, random)) {
    const key = keys.get(card.id)!;
    if (fronts.has(key)) continue;
    const text = keyText(key);
    fronts.set(key, { id: card.id, text, grams: bigrams(text) });
    yield { made: 0, total };
  }
  let rightFronts: ReturnType<typeof alsoRight> | undefined;
  if (backLines) {
    const backs = new Map<string, Set<string>>();
    for (const card of cards) {
      backs.set(card.id, new Set(backLines(card).map(itemKey).filter(Boolean)));
      yield { made: 0, total };
    }
    rightFronts = alsoRight(keys, backs);
  }
  const questions: QuizQuestion[] = [];
  let made = 0;
  for (const card of shuffled(askedCards, random)) {
    const answerKey = keys.get(card.id)!;
    const answer = fronts.get(answerKey)!;
    const right = rightFronts?.(card);
    const different = [...fronts].filter(([key]) => key !== answerKey);
    const wrong = right ? different.filter(([key]) => !right.has(key)) : different;
    const scored = shuffled(wrong.length ? wrong : different, random).map(([, front]) => {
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
    if (distractors.length) questions.push({ cardId: card.id, choiceIds: shuffled([card.id, ...distractors], random) });
    yield { made: ++made, total };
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

/**
 * Compares items by their letters and digits only, so "경합성 있음" and "경합성있음." are the same item.
 * Not `toLocaleLowerCase`: Korean has no casing rules of its own, and on Android each call takes milliseconds.
 */
const itemKey = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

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
/** Wrong items compared per question. A whole folder lists thousands; a random part of them is as good and far faster. */
const LIST_QUIZ_CANDIDATES = 300;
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
export const buildListQuiz = <T extends { id: string }>(
  cards: T[],
  source: ListQuizSource<T>,
  options?: QuizOptions
): ListQuizQuestion[] => finishBuild(buildListQuizSteps(cards, source, options));

/** `buildListQuiz` in small steps (see `buildQuizSteps`). Only cards that list items count as questions to make. */
export function* buildListQuizSteps<T extends { id: string }>(
  cards: T[],
  { items, frontKey }: ListQuizSource<T>,
  { choiceCount = LIST_QUIZ_CHOICE_COUNT, random = Math.random, onlyIds }: QuizOptions = {}
): Generator<QuizBuildProgress, ListQuizQuestion[]> {
  const lists = new Map<string, string[]>();
  const fronts = new Map<string, { text: string; grams: Set<string> }>();
  for (const card of cards) {
    lists.set(card.id, items(card));
    const text = keyText(frontKey(card));
    fronts.set(card.id, { text, grams: bigrams(text) });
    yield { made: 0, total: 0 };
  }
  const asked = onlyIds ? new Set(onlyIds) : null;
  const askedCards = asked ? cards.filter((card) => asked.has(card.id)) : cards;
  const total = askedCards.filter((card) => lists.get(card.id)!.length).length;
  // Every distinct item once, credited to a random card among those that list it.
  const pool = new Map<string, { text: string; key: string; grams: Set<string>; cardId: string }>();
  for (const card of shuffled(cards, random)) {
    for (const text of lists.get(card.id)!) {
      const key = itemKey(text);
      if (!pool.has(key)) pool.set(key, { text, key, grams: bigrams(key), cardId: card.id });
    }
    yield { made: 0, total };
  }
  const everyItem = [...pool.values()];
  const questions: ListQuizQuestion[] = [];
  let made = 0;
  for (const card of shuffled(askedCards, random)) {
    const answers = lists.get(card.id)!;
    if (!answers.length) continue;
    const answerKeys = answers.map(itemKey);
    const answerGrams = answerKeys.map(bigrams);
    const taken = new Set(answerKeys);
    const front = fronts.get(card.id)!;
    const need = listDistractorCount(answers.length, choiceCount);
    const candidates = shuffled(everyItem.filter((item) => !taken.has(item.key)), random).slice(0, Math.max(LIST_QUIZ_CANDIDATES, need * 2));
    const scored = candidates.map((item) => {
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
    if (distractors.length >= LIST_QUIZ_MIN_DISTRACTORS)
      questions.push({
        cardId: card.id,
        choices: shuffled(
          [...answers.map((text) => ({ text, correct: true })), ...distractors.map((text) => ({ text, correct: false }))],
          random
        ),
      });
    yield { made: ++made, total };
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

/** The answer to a list question: correct picks against the number of answers. */
export function listQuizAnswer(question: ListQuizQuestion, picked: number[]): QuizAnswer {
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
