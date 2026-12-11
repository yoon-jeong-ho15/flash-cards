import { isCardEmpty, plainText, sortSets } from '@flashcards/shared';
import type { Card, CardInput, CardSet, SetSortOption } from './types';

export { plainText, sortSets };
export const hasContent = (card: CardInput): boolean => !isCardEmpty(card);
export const matches = (text: string, query: string) => text.toLocaleLowerCase('ko-KR').includes(query.trim().toLocaleLowerCase('ko-KR'));
export const cardMatches = (card: Card, query: string) => matches(plainText(`${card.termRichText} ${card.definitionRichText}`), query);
/** Folders and sets match on their title or description. */
export const titleMatches = (item: { title: string; description?: string }, query: string) =>
  matches(`${item.title} ${item.description || ''}`, query);
/** A set matches on its title/description or the content of any of its cards. */
export const setMatches = (cardSet: CardSet, cards: Card[], query: string) =>
  titleMatches(cardSet, query) || cards.some(card => card.setId === cardSet.id && cardMatches(card, query));
export type Tally = { total: number; learned: number };
const emptyTally: Tally = { total: 0, learned: 0 };
/** Card and learned counts per set, computed in one pass over all cards. */
export function setTallies(cards: Card[]): Map<string, Tally> {
  const result = new Map<string, Tally>();
  for (const card of cards) {
    const tally = result.get(card.setId) ?? { total: 0, learned: 0 };
    tally.total++;
    if (card.learned) tally.learned++;
    result.set(card.setId, tally);
  }
  return result;
}
export const tallyOf = (tallies: Map<string, Tally>, setId: string) => tallies.get(setId) ?? emptyTally;
export const orderedCards = (cards: Card[], setId: string) => cards.filter(c => c.setId === setId).sort((a, b) =>
  (a.order ?? Infinity) - (b.order ?? Infinity) || a.id.localeCompare(b.id));
export function folderCards(cards: Card[], sets: CardSet[], folderId: string): Card[] {
  const setIds = new Set(sets.filter(item => item.folderId === folderId).map(item => item.id));
  return cards.filter(card => setIds.has(card.setId));
}
export function orderedFolderCards(cards: Card[], sets: CardSet[], folderId: string, sort: SetSortOption = 'date-desc'): Card[] {
  return sortSets(sets.filter(item => item.folderId === folderId), sort)
    .flatMap(item => orderedCards(cards, item.id));
}
export function shuffled<T>(items: T[], random = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
  return copy;
}
