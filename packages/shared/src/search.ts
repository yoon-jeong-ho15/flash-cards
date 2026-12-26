import type { Card, CardSet } from '@flashcards/types';
import { plainText } from './richText';

/** Not `toLocaleLowerCase`, which is slow on Android (see `itemKey` in the types package). */
const normalize = (text: string) => text.toLowerCase();

/** Case-insensitive search; a blank query matches everything. */
export const textMatches = (text: string, query: string): boolean => normalize(text).includes(normalize(query.trim()));

/** Cards match on the visible text of both sides, read as one line. */
export const cardMatches = (card: Pick<Card, 'termRichText' | 'definitionRichText'>, query: string): boolean =>
  !query.trim() || textMatches(plainText(`${card.termRichText} ${card.definitionRichText}`), query);

/** Folders and sets match on their title or description. */
export const titleMatches = (item: { title: string; description?: string }, query: string): boolean =>
  textMatches(`${item.title} ${item.description || ''}`, query);

/** A set matches on its title/description or the content of any of its cards. */
export const setMatches = (cardSet: Pick<CardSet, 'id' | 'title' | 'description'>, cards: Card[], query: string): boolean =>
  titleMatches(cardSet, query) || cards.some((card) => card.setId === cardSet.id && cardMatches(card, query));
