import { Parser } from 'htmlparser2';
import type { Card } from '@flashcards/types';

/** Decode entities and return visible text without markup or image URLs. */
export function plainText(html: string): string {
  let text = '';
  let hidden = 0;
  const parser = new Parser({
    onopentag(name) { if (['script', 'style'].includes(name)) hidden++; if (['p', 'br', 'li'].includes(name)) text += ' '; },
    onclosetag(name) { if (['script', 'style'].includes(name)) hidden = Math.max(0, hidden - 1); },
    ontext(value) { if (!hidden) text += value; },
  }, { decodeEntities: true });
  parser.end(html);
  return text.replace(/[\s​﻿]+/g, ' ').trim();
}

/** Rich text with an inline image counts as content even without text. */
export function isRichTextEmpty(html?: string | null): boolean {
  return !html || (!/<img\b/i.test(html) && !plainText(html));
}

type CardContent = Partial<Pick<Card, 'termRichText' | 'definitionRichText' | 'frontImageUrl' | 'backImageUrl' | 'imageUrl'>>;
const hasUrl = (url?: string | null) => Boolean(url && url.trim());

/** A card is empty when neither side has text, an inline image or an attached image. */
export function isCardEmpty(card: CardContent): boolean {
  return isRichTextEmpty(card.termRichText) && isRichTextEmpty(card.definitionRichText) &&
    !hasUrl(card.frontImageUrl) && !hasUrl(card.backImageUrl) && !hasUrl(card.imageUrl);
}
