import { sameValue } from '@flashcards/types';

/** `after` with every item that equals its old one replaced by the old object; `before` itself if nothing changed. */
export function reuseItems<T extends { id: string }>(before: T[], after: T[]): T[] {
  const old = new Map(before.map(item => [item.id, item]));
  const items = after.map(item => {
    const previous = old.get(item.id);
    return previous && sameValue(previous, item) ? previous : item;
  });
  return items.length === before.length && items.every((item, index) => item === before[index]) ? before : items;
}
