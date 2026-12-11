
export { bounded, cardDataImages, imageFields, replaceCardImage } from '@flashcards/shared';

export function validateDocument(data: Record<string, unknown>): void {
  // Conservative JSON upper bound for this flat schema, plus room for document names/metadata.
  if (new TextEncoder().encode(JSON.stringify(data)).length > 1024 * 1024 - 16384) {
    throw new Error(`카드 또는 자료(${data.id})가 너무 큽니다. 본문을 나누거나 이미지를 줄인 후 다시 동기화해 주세요. 원본은 보관됩니다.`);
  }
}
