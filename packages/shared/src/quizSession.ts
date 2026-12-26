import type { AnsweredEarlier, Card } from '@flashcards/types';
import type { QuizKind } from './quizKinds';

/** One round of a quiz: the questions asked and the answers so far. */
export interface QuizSession<Q, A> {
  asked: Q[];
  index: number;
  /** Submitted answers per card; a question is answered once it has an entry here. */
  answers: Record<string, A>;
  round: number;
  /** Cards answered on an earlier visit, which the round counts on from; unset for a round of its own. */
  answeredEarlier?: AnsweredEarlier;
}

/** Where the round stands, as shown above a question. An earlier visit's cards count too. */
export interface QuizHeaderProgress {
  /** The number of the question on screen, from 1. */
  position: number;
  total: number;
  correctCount: number;
  /** `correctCount` leaves the earlier visit out, because how that went is not known for every card. */
  isCorrectThisVisitOnly: boolean;
}

/** How the round went so far, an earlier visit included. */
export interface QuizOutcome<Q> {
  /** Cards whose outcome is known: the right and the wrong ones. */
  total: number;
  correctCount: number;
  /** `question` is unset for a card answered on an earlier visit, whose question and answer are gone. */
  wrong: { cardId: string; question?: Q }[];
  /** Cards answered earlier without a known outcome. */
  unknownCount: number;
}

export interface QuizProgress<Q, A> {
  /** The asked questions that deleted cards did not break. */
  questions: Q[];
  finished: boolean;
  /** The question on screen; undefined once finished. */
  question: Q | undefined;
  /** What was submitted for `question`; undefined until then. */
  answer: A | undefined;
  header: QuizHeaderProgress;
  outcome: QuizOutcome<Q>;
}

/** A round about to start with questions already made. */
export const quizSessionOf = <Q, A>(asked: Q[], round = 1, answeredEarlier?: AnsweredEarlier): QuizSession<Q, A> => ({
  asked,
  index: 0,
  answers: {},
  round,
  answeredEarlier,
});

/** Asks `onlyIds`, or every card when undefined. */
export const startQuizSession = <Q extends { cardId: string }, A>(
  kind: QuizKind<Q, A>,
  cards: Card[],
  onlyIds: string[] | undefined,
  round = 1,
  answeredEarlier?: AnsweredEarlier
): QuizSession<Q, A> => quizSessionOf(kind.build(cards, onlyIds), round, answeredEarlier);

/** Where the round stands against the cards that still exist. */
export function quizProgress<Q extends { cardId: string }, A>(
  kind: QuizKind<Q, A>,
  { asked, index, answers, answeredEarlier }: QuizSession<Q, A>,
  existingIds: Set<string>
): QuizProgress<Q, A> {
  const questions = kind.reconcile(asked, existingIds);
  const finished = index >= questions.length;
  const question = finished ? undefined : questions[index];
  const answered = questions.filter((q) => answers[q.cardId] !== undefined);
  const wrong = answered.filter((q) => !kind.isCorrect(q, answers[q.cardId]));
  const correctThisVisit = answered.length - wrong.length;

  const existing = (ids: string[] = []) => ids.filter((id) => existingIds.has(id));
  const earlier = {
    right: existing(answeredEarlier?.right),
    wrong: existing(answeredEarlier?.wrong),
    unknown: existing(answeredEarlier?.unknown),
  };
  const earlierCount = earlier.right.length + earlier.wrong.length + earlier.unknown.length;
  const isCorrectThisVisitOnly = earlier.unknown.length > 0;
  const correctCount = earlier.right.length + correctThisVisit;
  const allWrong = [...earlier.wrong.map((cardId) => ({ cardId })), ...wrong.map((q) => ({ cardId: q.cardId, question: q }))];
  return {
    questions,
    finished,
    question,
    answer: question && answers[question.cardId],
    header: {
      position: earlierCount + index + 1,
      total: earlierCount + questions.length,
      correctCount: isCorrectThisVisitOnly ? correctThisVisit : correctCount,
      isCorrectThisVisitOnly,
    },
    outcome: { total: correctCount + allWrong.length, correctCount, wrong: allWrong, unknownCount: earlier.unknown.length },
  };
}

/** Every card of a bundle, also when this visit asks only the rest of it. Undefined stands for every card there is. */
export const wholeBundleIds = (onlyIds: string[] | undefined, earlier: AnsweredEarlier | undefined): string[] | undefined =>
  onlyIds && earlier ? [...earlier.right, ...earlier.wrong, ...earlier.unknown, ...onlyIds] : onlyIds;

/** Records the answer to a card's question; the first one stands. */
export const answerQuiz = <Q, A>(session: QuizSession<Q, A>, cardId: string, answer: A): QuizSession<Q, A> =>
  session.answers[cardId] !== undefined
    ? session
    : { ...session, answers: { ...session.answers, [cardId]: answer } };

/** Steps back to the question before; from the result, `total` (the questions left) makes that the last one. */
export const previousQuestion = <Q, A>(session: QuizSession<Q, A>, total: number): QuizSession<Q, A> => ({
  ...session,
  index: Math.max(0, Math.min(session.index, total) - 1),
});
