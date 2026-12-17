import type { Card } from '../types';

/** Search visible rich text instead of matching HTML tags and image URLs. */
export function richTextToText(html: string): string {
  return new DOMParser().parseFromString(html, 'text/html').body.textContent || '';
}

/** What a choice looks like to the learner: fronts that read the same must never be offered side by side. */
export function quizFrontKey(card: Pick<Card, 'termRichText' | 'frontImageUrl'>): string {
  const text = richTextToText(card.termRichText).replace(/\s+/g, ' ').trim().toLocaleLowerCase('ko-KR');
  return text || card.frontImageUrl ? `${text}\u0000${card.frontImageUrl ?? ''}` : card.termRichText;
}
