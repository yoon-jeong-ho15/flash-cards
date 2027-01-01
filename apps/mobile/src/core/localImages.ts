import { imageFields, LOCAL_IMAGE_PREFIX, mapSources, replaceCardImage } from '@flashcards/shared';
import type { Card } from '@flashcards/types';

type ImageFields = Pick<Card, 'termRichText' | 'definitionRichText' | 'frontImageUrl' | 'backImageUrl' | 'imageUrl'>;

const fileName = /^[0-9a-f]{64}\.(png|jpg|gif|webp)$/;
export const localImageRef = (name: string) => `${LOCAL_IMAGE_PREFIX}${name}`;
/** The file name a reference stands for, only if it cannot point anywhere else. */
export const localImageName = (url: string) => {
  if (!url.startsWith(LOCAL_IMAGE_PREFIX)) return null;
  const name = url.slice(LOCAL_IMAGE_PREFIX.length);
  return fileName.test(name) ? name : null;
};

export function cardImageUrls(card: ImageFields): string[] {
  const urls = new Set<string>();
  const collect = (url: string) => { if (url) urls.add(url); return url; };
  for (const key of imageFields) collect(card[key] || '');
  mapSources(card.termRichText, collect);
  mapSources(card.definitionRichText, collect);
  return [...urls];
}

const isDataImage = (url: string) => /^data:/i.test(url);
export const hasDataImages = (card: ImageFields) => cardImageUrls(card).some(isDataImage);

/** Saves the card's data: pictures and refers to them instead. Returns the same object if nothing changes. */
export async function externalizeCard<T extends ImageFields>(card: T, save: (dataUrl: string) => Promise<string | null>): Promise<T> {
  let output = card;
  for (const url of cardImageUrls(card).filter(isDataImage)) {
    const ref = await save(url);
    // replaceCardImage only touches the image fields.
    if (ref !== null) output = replaceCardImage(output as unknown as Card, url, ref) as unknown as T;
  }
  return output;
}
