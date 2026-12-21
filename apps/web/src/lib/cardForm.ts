import type { Card } from '../types';

/** A card as the set editor holds it. New cards have a `temp-` id until they are saved. */
export interface CardFormItem {
  id?: string;
  order?: number;
  termRichText: string;
  definitionRichText: string;
  frontImageUrl?: string;
  backImageUrl?: string;
  imageUrl?: string;
}

const tempCardId = () => `temp-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
const backImage = (card: CardFormItem) => card.backImageUrl || card.imageUrl;

export const emptyCardForm = (): CardFormItem => ({ id: tempCardId(), termRichText: '', definitionRichText: '' });

export const toCardForm = (card: Card): CardFormItem => ({
  id: card.id,
  order: card.order,
  termRichText: card.termRichText,
  definitionRichText: card.definitionRichText,
  frontImageUrl: card.frontImageUrl,
  backImageUrl: backImage(card),
  imageUrl: backImage(card),
});

/** What is saved for the card at `index`; a new card has no id yet. */
export const fromCardForm = (card: CardFormItem, index: number) => ({
  id: card.id?.startsWith('temp-') ? undefined : card.id,
  order: index,
  termRichText: card.termRichText || '<p></p>',
  definitionRichText: card.definitionRichText || '<p></p>',
  frontImageUrl: card.frontImageUrl,
  backImageUrl: backImage(card),
  imageUrl: backImage(card),
});

export function insertCard(cards: CardFormItem[], index: number, card: CardFormItem): CardFormItem[] {
  return [...cards.slice(0, index), card, ...cards.slice(index)];
}

/** Puts a copy right after the card, under the given new id. */
export function duplicateCard(cards: CardFormItem[], index: number, id: string): CardFormItem[] {
  const source = cards[index];
  if (!source) return cards;
  const { order: _order, ...content } = source;
  return insertCard(cards, index + 1, { ...content, id });
}

/** Swaps the card with the one `step` places away; unchanged when there is none. */
export function moveCard(cards: CardFormItem[], index: number, step: 1 | -1): CardFormItem[] {
  const target = index + step;
  if (!cards[index] || !cards[target]) return cards;
  const next = [...cards];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export const sameCardForms = (a: CardFormItem[], b: CardFormItem[]): boolean =>
  a.length === b.length &&
  a.every((card, i) =>
    card.termRichText === b[i].termRichText &&
    card.definitionRichText === b[i].definitionRichText &&
    card.frontImageUrl === b[i].frontImageUrl &&
    backImage(card) === backImage(b[i])
  );
