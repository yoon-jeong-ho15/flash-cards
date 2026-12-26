import type { Card } from '@flashcards/types';
import type { QuizKind } from './quizKinds';

/** One round of a quiz: the questions asked and the answers so far. */
export interface QuizSession<Q, A> {
  asked: Q[];
  index: number;
  /** Submitted answers per card; a question is answered once it has an entry here. */
  answers: Record<string, A>;
  round: number;
}

export interface QuizProgress<Q, A> {
  /** The asked questions that deleted cards did not break. */
  questions: Q[];
  finished: boolean;
  /** The question on screen; undefined once finished. */
  question: Q | undefined;
  /** What was submitted for `question`; undefined until then. */
  answer: A | undefined;
  correctCount: number;
  wrong: Q[];
}

/** A round about to start with questions already made. */
export const quizSessionOf = <Q, A>(asked: Q[], round = 1): QuizSession<Q, A> => ({ asked, index: 0, answers: {}, round });

/** Asks `onlyIds`, or every card when undefined. */
export const startQuizSession = <Q extends { cardId: string }, A>(
  kind: QuizKind<Q, A>,
  cards: Card[],
  onlyIds: string[] | undefined,
  round = 1
): QuizSession<Q, A> => quizSessionOf(kind.build(cards, onlyIds), round);

/** Where the round stands against the cards that still exist. */
export function quizProgress<Q extends { cardId: string }, A>(
  kind: QuizKind<Q, A>,
  { asked, index, answers }: QuizSession<Q, A>,
  existingIds: Set<string>
): QuizProgress<Q, A> {
  const questions = kind.reconcile(asked, existingIds);
  const finished = index >= questions.length;
  const question = finished ? undefined : questions[index];
  const answered = questions.filter((q) => answers[q.cardId] !== undefined);
  const wrong = answered.filter((q) => !kind.isCorrect(q, answers[q.cardId]));
  return {
    questions,
    finished,
    question,
    answer: question && answers[question.cardId],
    correctCount: answered.length - wrong.length,
    wrong,
  };
}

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
