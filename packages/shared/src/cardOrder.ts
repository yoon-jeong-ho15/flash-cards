import type { Card, CardSet } from '@flashcards/types';

/** Cards with an `order` come first, by order; the rest, and equal orders, go by id. */
export function compareCards(a: Pick<Card, 'id' | 'order'>, b: Pick<Card, 'id' | 'order'>): number {
  if (a.order !== b.order) {
    if (a.order === undefined) return 1;
    if (b.order === undefined) return -1;
    return a.order - b.order;
  }
  return a.id.localeCompare(b.id);
}

/** A copy of the cards in study order. */
export const sortCards = <T extends Pick<Card, 'id' | 'order'>>(cards: readonly T[]): T[] => [...cards].sort(compareCards);

/** Every card of the folder's sets, in stored order. */
export function folderCards<C extends Pick<Card, 'setId'>>(
  cards: C[],
  sets: Pick<CardSet, 'id' | 'folderId'>[],
  folderId: string
): C[] {
  const setIds = new Set(sets.filter((set) => set.folderId === folderId).map((set) => set.id));
  return cards.filter((card) => setIds.has(card.setId));
}
