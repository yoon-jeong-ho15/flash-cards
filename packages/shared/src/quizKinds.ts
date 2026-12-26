import {
  buildListQuiz,
  buildListQuizSteps,
  buildQuiz,
  buildQuizSteps,
  canBuildListQuiz,
  canBuildQuiz,
  isListAnswerCorrect,
  listItems,
  listQuizAnswer,
  reconcileListQuiz,
  reconcileQuiz,
  richTextLines,
  type Card,
  type ListQuizQuestion,
  type QuizAnswer,
  type QuizBuildProgress,
  type QuizMode,
  type QuizQuestion,
} from '@flashcards/types';
import { plainText } from './richText';

/**
 * What a choice looks like to the learner: fronts that read the same must never be offered side by side.
 * Not `toLocaleLowerCase`, which is slow on Android (see `itemKey` in the types package).
 */
export function quizFrontKey(card: Pick<Card, 'termRichText' | 'frontImageUrl'>): string {
  const text = plainText(card.termRichText).toLowerCase();
  return text || card.frontImageUrl ? `${text}\u0000${card.frontImageUrl ?? ''}` : card.termRichText;
}

const itemsByCard = new WeakMap<Card, string[]>();
/** The list items of a card's back (see `listItems`), for the "pick every item" test. Cached per card object, which edits replace. */
export function cardListItems(card: Card): string[] {
  let items = itemsByCard.get(card);
  if (!items) itemsByCard.set(card, (items = listItems(richTextLines(card.definitionRichText, plainText))));
  return items;
}
/** True when the card's items changed after the question was made, whose choices keep their old text. */
export const isListQuestionOutdated = (question: ListQuizQuestion, card: Card): boolean => {
  const asked = question.choices.filter((choice) => choice.correct).map((choice) => choice.text);
  return [...asked].sort().join('\n') !== [...cardListItems(card)].sort().join('\n');
};
export const hasListItems = (card: Card): boolean => cardListItems(card).length > 0;

/** What sets one kind of quiz apart: how questions are made and judged. `A` is what the learner submits. */
export interface QuizKind<Q extends { cardId: string }, A> {
  /** Whether these cards are enough for a quiz. */
  canBuild: (cards: Card[]) => boolean;
  /** Asks `onlyIds`, or every card when undefined; wrong choices come from all of `cards`. */
  build: (cards: Card[], onlyIds: string[] | undefined) => Q[];
  /** `build` in small steps, for a screen that shows how far it is. */
  buildSteps: (cards: Card[], onlyIds: string[] | undefined) => Generator<QuizBuildProgress, Q[]>;
  /** Drops what deleted cards left broken. */
  reconcile: (questions: Q[], existingIds: Set<string>) => Q[];
  isCorrect: (question: Q, answer: A) => boolean;
  /** What "모르겠어요" submits: an answer that is always wrong. */
  dontKnow: A;
  /** The answer as the card's memory records it. */
  toReview: (question: Q, answer: A) => QuizAnswer;
}

const choiceBackLines = (card: Card) => richTextLines(card.definitionRichText, plainText);
const listSource = { items: cardListItems, frontKey: quizFrontKey };

/** Back shown, front picked among four; the answer is the picked card's id. */
export const choiceQuiz: QuizKind<QuizQuestion, string> = {
  canBuild: (cards) => canBuildQuiz(cards, quizFrontKey),
  build: (cards, onlyIds) => buildQuiz(cards, quizFrontKey, { onlyIds, backLines: choiceBackLines }),
  buildSteps: (cards, onlyIds) => buildQuizSteps(cards, quizFrontKey, { onlyIds, backLines: choiceBackLines }),
  reconcile: reconcileQuiz,
  isCorrect: (question, choiceId) => choiceId === question.cardId,
  dontKnow: 'dont-know',
  toReview: (question, choiceId) => ({ kind: 'choice', correct: choiceId === question.cardId }),
};

/** Front shown, every item of the back picked; the answer is the picked choices' positions. */
export const listQuiz: QuizKind<ListQuizQuestion, number[]> = {
  canBuild: (cards) => canBuildListQuiz(cards, cardListItems),
  build: (cards, onlyIds) => buildListQuiz(cards, listSource, { onlyIds }),
  buildSteps: (cards, onlyIds) => buildListQuizSteps(cards, listSource, { onlyIds }),
  reconcile: reconcileListQuiz,
  isCorrect: isListAnswerCorrect,
  dontKnow: [],
  toReview: listQuizAnswer,
};

/** Which quizzes these cards are enough for. */
export const availableQuizModes = (cards: Card[]): Record<QuizMode, boolean> => ({
  choice: choiceQuiz.canBuild(cards),
  list: listQuiz.canBuild(cards),
});
