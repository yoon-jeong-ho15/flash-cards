import { useEffect, useMemo, useRef, useState } from 'react';
import { answerQuiz, previousQuestion, quizProgress, quizSessionOf, wholeBundleIds, type QuizKind, type QuizSession } from '@flashcards/shared';
import { claimFirstAnswer, type AnsweredEarlier, type QuizBuildProgress } from '@flashcards/types';
import { runFor } from '../core/slices';
import type { Card } from '../core/types';
import { store } from '../platform/runtime';
import { showError } from './kit';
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

/**
 * How long each turn of work may hold the JS thread, and so a touch on the exit button. Shorter turns waste more time
 * between them. Questions ready within the first turn start the quiz without a loading screen.
 */
const SLICE_MS = 100;
/** How often the progress on screen moves. Rendering after every slice would make the wait far longer. */
const PROGRESS_MS = 200;

type BuildSteps<Q> = Iterator<QuizBuildProgress, Q[]>;
interface Visit<Q, A> {
  /** Without questions while `pending`. */
  session: QuizSession<Q, A>;
  /** The round's questions are still being made. */
  pending?: { steps: BuildSteps<Q>; progress: QuizBuildProgress };
}

/** Makes questions for one turn: the round starts once all are made, and is pending until then. */
function prepareRound<Q, A>(steps: BuildSteps<Q>, round: number, answeredEarlier?: AnsweredEarlier): Visit<Q, A> {
  const step = runFor(steps, SLICE_MS);
  if (step.done) return { session: quizSessionOf(step.value, round, answeredEarlier) };
  return { session: quizSessionOf([], round, answeredEarlier), pending: { steps, progress: step.value } };
}

/** One visit to a quiz screen: the questions, the answers so far, retry rounds, and recording each card's first answer. */
export function useQuizSession<Q extends { cardId: string }, A>(
  kind: QuizKind<Q, A>,
  { cards, onlyIds, answeredEarlier, onFinished }: QuizSessionOptions
) {
  const startRound = (ids: string[] | undefined, round: number, earlier?: AnsweredEarlier) =>
    prepareRound<Q, A>(kind.buildSteps(cards, ids), round, earlier);
  const [{ session, pending }, setVisit] = useState(() => startRound(onlyIds, 1, answeredEarlier));
  const setSession = (update: (previous: QuizSession<Q, A>) => QuizSession<Q, A>) =>
    setVisit((visit) => (visit.pending ? visit : { session: update(visit.session) }));

  // Making hundreds of questions takes seconds, so it goes in turns with rendering and touches. Leaving the screen ends it.
  const [failure, setFailure] = useState<{ error: unknown }>();
  const steps = pending?.steps;
  const { round, answeredEarlier: roundEarlier } = session;
  useEffect(() => {
    if (!steps) return;
    let shownAt = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const work = () => {
      try {
        const visit = prepareRound<Q, A>(steps, round, roundEarlier);
        if (visit.pending) timer = setTimeout(work, 0);
        if (visit.pending && Date.now() - shownAt < PROGRESS_MS) return;
        shownAt = Date.now();
        setVisit(visit);
      } catch (error) {
        setFailure({ error });
      }
    };
    timer = setTimeout(work, 0);
    return () => clearTimeout(timer);
  }, [steps, round, roundEarlier]);
  // Thrown here, it reaches the error boundary; thrown from the timer, it would close the app.
  if (failure) throw failure.error;

  // Cards already scored while this screen is open, across retry rounds and restarts.
  const scored = useRef(new Set<string>());

  const byId = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);
  // Cards deleted elsewhere (another device) drop out instead of leaving a broken question.
  const progress = useMemo(() => quizProgress(kind, session, new Set(byId.keys())), [kind, session, byId]);
  const { questions, finished, question, answer, outcome } = progress;

  const submit = (value: A) => {
    if (!question || answer !== undefined) return;
    setSession((previous) => answerQuiz(previous, question.cardId, value));
    // Only a card's first answer on this screen counts toward the card's memory.
    if (claimFirstAnswer(scored.current, question.cardId)) {
      void store.recordReview(question.cardId, kind.toReview(question, value)).catch(showError);
    }
  };
  const next = () => {
    if (answer !== undefined) setSession((previous) => ({ ...previous, index: previous.index + 1 }));
  };

  useFinishedOnce(finished && questions.length > 0, onFinished);

  return {
    ...progress,
    /** Set while the questions are still being made. */
    preparing: pending?.progress,
    byId,
    index: session.index,
    round,
    answers: session.answers,
    submit,
    next,
    /** Shows the question before, with its answer; that answer and its score stand. */
    previous: () => setSession((session) => previousQuestion(session, questions.length)),
    /** Asks only the wrong ones again, as the next round. */
    retryWrong: () => setVisit(startRound(outcome.wrong.map(({ cardId }) => cardId), round + 1)),
    /** Starts over with everything, back at round 1. */
    restartAll: () => setVisit(startRound(wholeBundleIds(onlyIds, answeredEarlier), 1)),
  };
}

/** What a quiz screen gets back from `useQuizSession`. */
export type QuizVisit<Q extends { cardId: string }, A> = ReturnType<typeof useQuizSession<Q, A>>;
