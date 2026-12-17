import { averageFamiliarity, familiarityLevel } from '@flashcards/types';
import type { Card } from './types';

export type SetLevelFilter = 'unfamiliar' | 'learning' | 'familiar';

type Scored = Pick<Card, 'familiarity'>;

/** True when one card's score is in the level; unrated cards count as unfamiliar. */
export function cardMatchesLevel(score: number | undefined, filter: SetLevelFilter): boolean {
  const level = familiarityLevel(score);
  return filter === 'unfamiliar' ? level === 'unfamiliar' || level === 'unrated' : level === filter;
}

/** True when a set's average level matches the filter; a set with no cards matches no level. */
export function matchesSetLevel(cards: Scored[], filter: SetLevelFilter): boolean {
  if (!cards.length) return false;
  return cardMatchesLevel(averageFamiliarity(cards), filter);
}

/** Cards not yet at the familiar level, including unrated ones. */
export const unfamiliarCount = (cards: Scored[]) => cards.filter(card => familiarityLevel(card.familiarity) !== 'familiar').length;
