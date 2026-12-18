import { isCardEmpty, plainText, sortSets } from '@flashcards/shared';
import { EMPTY_RECALL_TALLY, listItems, richTextLines, tallyRecallBySet, type RecallTally } from '@flashcards/types';
import type { Card, CardInput, CardSet, SetSortOption } from './types';

export { plainText, sortSets };
export const hasContent = (card: CardInput): boolean => !isCardEmpty(card);
export const matches = (text: string, query: string) => text.toLocaleLowerCase('ko-KR').includes(query.trim().toLocaleLowerCase('ko-KR'));
export const cardMatches = (card: Card, query: string) => matches(plainText(`${card.termRichText} ${card.definitionRichText}`), query);
/** What a quiz choice looks like to the learner: fronts that read the same must never be offered side by side. */
export function quizFrontKey(card: Pick<Card, 'termRichText' | 'frontImageUrl'>): string {
  const text = plainText(card.termRichText).toLocaleLowerCase('ko-KR');
  return text || card.frontImageUrl ? `${text}\u0000${card.frontImageUrl ?? ''}` : card.termRichText;
}
const itemsByCard = new WeakMap<Card, string[]>();
/** The list items of a card's back (see `listItems`), for the "pick every item" test. Cached per card object, which edits replace. */
export function cardListItems(card: Card): string[] {
  let items = itemsByCard.get(card);
  if (!items) itemsByCard.set(card, (items = listItems(richTextLines(card.definitionRichText, plainText))));
  return items;
}
/** Folders and sets match on their title or description. */
export const titleMatches = (item: { title: string; description?: string }, query: string) =>
  matches(`${item.title} ${item.description || ''}`, query);
/** A set matches on its title/description or the content of any of its cards. */
export const setMatches = (cardSet: CardSet, cards: Card[], query: string) =>
  titleMatches(cardSet, query) || cards.some(card => card.setId === cardSet.id && cardMatches(card, query));
export type Tally = RecallTally;
/** Card count, new-card count, remembered count and average recall per set at `now`, in one pass over all cards. */
export const setTallies = (cards: Card[], now: number): Map<string, Tally> => tallyRecallBySet(cards, now);
export const tallyOf = (tallies: Map<string, Tally>, setId: string) => tallies.get(setId) ?? EMPTY_RECALL_TALLY;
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
