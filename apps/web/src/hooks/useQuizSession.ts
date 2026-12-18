import { useMemo, useRef, useState } from 'react';
import { claimFirstAnswer, type QuizAnswer } from '@flashcards/types';
import type { Card } from '../types';
import { useFlashcardStore } from '../store/useFlashcardStore';
import { useFinishedOnce } from './useQuizSource';

/** What sets one kind of quiz apart: how questions are made and judged. `A` is what the learner submits. */
export interface QuizKind<Q extends { cardId: string }, A> {
  build: (cards: Card[], onlyIds: string[] | undefined) => Q[];
  /** Drops what deleted cards left broken. */
  reconcile: (questions: Q[], existingIds: Set<string>) => Q[];
  isCorrect: (question: Q, answer: A) => boolean;
  /** The answer as the card's memory records it. */
  toReview: (question: Q, answer: A) => QuizAnswer;
}

interface QuizSessionOptions {
  /** Every card choices may come from. */
  cards: Card[];
  /** Cards to ask; undefined asks every card. */
  onlyIds: string[] | undefined;
  /** Called once when the result screen first shows. */
  onFinished?: () => void;
}

/** One visit to a quiz screen: the questions, the answers so far, retry rounds, and recording each card's first answer. */
export function useQuizSession<Q extends { cardId: string }, A>(
  kind: QuizKind<Q, A>,
  { cards, onlyIds, onFinished }: QuizSessionOptions
) {
  const [asked, setAsked] = useState<Q[]>(() => kind.build(cards, onlyIds));
  const [index, setIndex] = useState(0);
  // Submitted answers per card; a question is answered once it has an entry here.
  const [answers, setAnswers] = useState<Record<string, A>>({});
  const [round, setRound] = useState(1);
  const recordReview = useFlashcardStore((state) => state.recordReview);
  // Cards already scored while this screen is open, across retry rounds and restarts.
  const scored = useRef(new Set<string>());

  const byId = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);
  // Cards deleted elsewhere (another tab or device) drop out instead of leaving a broken question.
  const questions = useMemo(() => kind.reconcile(asked, new Set(byId.keys())), [kind, asked, byId]);
  const finished = index >= questions.length;
  const question = finished ? undefined : questions[index];
  const answer: A | undefined = question && answers[question.cardId];
  const answered = questions.filter((q) => answers[q.cardId] !== undefined);
  const wrong = answered.filter((q) => !kind.isCorrect(q, answers[q.cardId]));

  const start = (ids: string[] | undefined, nextRound: number) => {
    setAsked(kind.build(cards, ids));
    setAnswers({});
    setIndex(0);
    setRound(nextRound);
  };
  const submit = (value: A) => {
    if (!question || answer !== undefined) return;
    setAnswers((previous) => ({ ...previous, [question.cardId]: value }));
    // Only a card's first answer on this screen counts toward the card's memory.
    if (claimFirstAnswer(scored.current, question.cardId)) {
      void recordReview(question.cardId, kind.toReview(question, value)).catch((error) =>
        console.error('Failed to record card review', error)
      );
    }
  };
  const next = () => {
    if (answer !== undefined) setIndex((value) => value + 1);
  };

  useFinishedOnce(finished && questions.length > 0, onFinished);

  return {
    byId,
    questions,
    index,
    round,
    finished,
    /** The question on screen; undefined once finished. */
    question,
    /** What was submitted for `question`; undefined until then. */
    answer,
    answers,
    correctCount: answered.length - wrong.length,
    wrong,
    submit,
    next,
    /** Asks only the wrong ones again, as the next round. */
    retryWrong: () => start(wrong.map((q) => q.cardId), round + 1),
    /** Starts over with everything, back at round 1. */
    restartAll: () => start(onlyIds, 1),
  };
}
