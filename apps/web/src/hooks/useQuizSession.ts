import { useMemo, useRef, useState } from 'react';
import { answerQuiz, previousQuestion, quizProgress, startQuizSession, wholeBundleIds, type QuizKind } from '@flashcards/shared';
import { claimFirstAnswer, type AnsweredEarlier } from '@flashcards/types';
import type { Card } from '../types';
import { useFlashcardStore } from '../store/useFlashcardStore';
import { useFinishedOnce } from './useQuizSource';

interface QuizSessionOptions {
  /** Every card choices may come from. */
  cards: Card[];
  /** Cards to ask; undefined asks every card. */
  onlyIds: string[] | undefined;
  /** Cards answered on an earlier visit, which the first round counts on from. */
  answeredEarlier?: AnsweredEarlier;
  /** Called once when the result screen first shows. */
  onFinished?: () => void;
}

/** One visit to a quiz screen: the questions, the answers so far, retry rounds, and recording each card's first answer. */
export function useQuizSession<Q extends { cardId: string }, A>(
  kind: QuizKind<Q, A>,
  { cards, onlyIds, answeredEarlier, onFinished }: QuizSessionOptions
) {
  const [session, setSession] = useState(() => startQuizSession(kind, cards, onlyIds, 1, answeredEarlier));
  const recordReview = useFlashcardStore((state) => state.recordReview);
  // Cards already scored while this screen is open, across retry rounds and restarts.
  const scored = useRef(new Set<string>());

  const byId = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);
  // Cards deleted elsewhere (another tab or device) drop out instead of leaving a broken question.
  const progress = useMemo(() => quizProgress(kind, session, new Set(byId.keys())), [kind, session, byId]);
  const { questions, finished, question, answer, outcome } = progress;

  const submit = (value: A) => {
    if (!question || answer !== undefined) return;
    setSession((previous) => answerQuiz(previous, question.cardId, value));
    // Only a card's first answer on this screen counts toward the card's memory.
    if (claimFirstAnswer(scored.current, question.cardId)) {
      void recordReview(question.cardId, kind.toReview(question, value)).catch((error) =>
        console.error('Failed to record card review', error)
      );
    }
  };
  const next = () => {
    if (answer !== undefined) setSession((previous) => ({ ...previous, index: previous.index + 1 }));
  };

  useFinishedOnce(finished && questions.length > 0, onFinished);

  return {
    ...progress,
    byId,
    index: session.index,
    round: session.round,
    answers: session.answers,
    submit,
    next,
    /** Shows the question before, with its answer; that answer and its score stand. */
    previous: () => setSession((session) => previousQuestion(session, questions.length)),
    /** Asks only the wrong ones again, as the next round. */
    retryWrong: () => setSession(startQuizSession(kind, cards, outcome.wrong.map(({ cardId }) => cardId), session.round + 1)),
    /** Starts over with everything, back at round 1. */
    restartAll: () => setSession(startQuizSession(kind, cards, wholeBundleIds(onlyIds, answeredEarlier))),
  };
}

/** What a quiz screen gets back from `useQuizSession`. */
export type QuizVisit<Q extends { cardId: string }, A> = ReturnType<typeof useQuizSession<Q, A>>;
