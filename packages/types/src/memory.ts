import { dateChrono, defineScheduler, Rating, State, type Grade } from 'ts-fsrs';
import {
  schedulerDesiredRetentionMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerScheduledDaysMiddleware,
} from 'ts-fsrs/middlewares';
import { FSRS6Model, FSRS6_DEFAULT_WEIGHTS } from 'ts-fsrs/models/fsrs-6';

import type { Card, CardMemory } from './models.ts';
import type { QuizAnswer } from './quiz.ts';

const DAY_MS = 86400000;

export type ReviewGrade = 'again' | 'hard' | 'good';

/** Grade of one quiz answer: choice right = good, wrong = again; list all = good, half or more = hard, else again. */
export function gradeOf(answer: QuizAnswer): ReviewGrade {
  if (answer.kind === 'choice') return answer.correct ? 'good' : 'again';
  if (answer.total > 0 && answer.hits >= answer.total) return 'good';
  if (answer.total > 0 && answer.hits / answer.total >= 0.5) return 'hard';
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
