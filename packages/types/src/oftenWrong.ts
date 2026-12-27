import type { Card } from './models.ts';
import { recallOf, type MemoryCard } from './recall.ts';

/** The name of the quiz wherever it is offered. */
export const OFTEN_WRONG_LABEL = '자주 틀리는 카드';
/** Times a card must have been forgotten. A new card's first wrong answer is not among them. */
export const OFTEN_WRONG_MIN_LAPSES = 2;
/** From this stability (days) on a card lasts well enough to leave the quiz, however often it was forgotten before. */
export const OFTEN_WRONG_MAX_STABILITY = 21;
export const OFTEN_WRONG_LIMIT = 20;

/** The cards an often-wrong quiz asks: the most forgotten, then the least likely recalled at `now`, then by id. */
export function oftenWrongIds(cards: (MemoryCard & Pick<Card, 'id'>)[], now: number): string[] {
  return cards
    .flatMap((card) => {
      const { memory } = card;
      if (!memory || memory.lapses < OFTEN_WRONG_MIN_LAPSES || memory.stability >= OFTEN_WRONG_MAX_STABILITY) return [];
      return [{ id: card.id, lapses: memory.lapses, recall: recallOf(card, now) ?? 0 }];
    })
    .sort((a, b) => b.lapses - a.lapses || a.recall - b.recall || (a.id < b.id ? -1 : 1))
    .slice(0, OFTEN_WRONG_LIMIT)
    .map(({ id }) => id);
}
