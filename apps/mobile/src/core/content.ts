import { cardMatches, folderCards, isCardEmpty, plainText, setMatches, sortCards, sortSets, titleMatches } from '@flashcards/shared';
import { EMPTY_RECALL_TALLY, tallyRecallBySet, type RecallTally } from '@flashcards/types';
import type { Card, CardInput, CardSet, SetSortOption } from './types';

export { cardMatches, folderCards, plainText, setMatches, sortSets, titleMatches };
export const hasContent = (card: CardInput): boolean => !isCardEmpty(card);
export type Tally = RecallTally;
/** Card count, new-card count, remembered count and average recall per set at `now`, in one pass over all cards. */
export const setTallies = (cards: Card[], now: number): Map<string, Tally> => tallyRecallBySet(cards, now);
export const tallyOf = (tallies: Map<string, Tally>, setId: string) => tallies.get(setId) ?? EMPTY_RECALL_TALLY;
export const orderedCards = (cards: Card[], setId: string) => sortCards(cards.filter(c => c.setId === setId));
export function orderedFolderCards(cards: Card[], sets: CardSet[], folderId: string, sort: SetSortOption = 'date-desc'): Card[] {
  return sortSets(sets.filter(item => item.folderId === folderId), sort)
    .flatMap(item => orderedCards(cards, item.id));
}
