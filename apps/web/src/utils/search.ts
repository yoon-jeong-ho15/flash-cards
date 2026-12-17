import { listItems, richTextLines, type Card } from '../types';

/** Search visible rich text instead of matching HTML tags and image URLs. */
export function richTextToText(html: string): string {
  return new DOMParser().parseFromString(html, 'text/html').body.textContent || '';
}

/** What a choice looks like to the learner: fronts that read the same must never be offered side by side. */
export function quizFrontKey(card: Pick<Card, 'termRichText' | 'frontImageUrl'>): string {
  const text = richTextToText(card.termRichText).replace(/\s+/g, ' ').trim().toLocaleLowerCase('ko-KR');
  return text || card.frontImageUrl ? `${text}\u0000${card.frontImageUrl ?? ''}` : card.termRichText;
}

const itemsByCard = new WeakMap<Card, string[]>();
/** The list items of a card's back (see `listItems`), for the "pick every item" test. Cached per card object, which edits replace. */
export function cardListItems(card: Card): string[] {
  let items = itemsByCard.get(card);
  if (!items) itemsByCard.set(card, (items = listItems(richTextLines(card.definitionRichText, richTextToText))));
  return items;
}
