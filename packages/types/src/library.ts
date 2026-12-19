import type { Card, CardSet, Folder } from './models.ts';

/** The folders, sets and cards outside archived folders. Returns the given arrays untouched when nothing is archived. */
export function activeLibrary<
  F extends Pick<Folder, 'id' | 'archivedAt'>,
  S extends Pick<CardSet, 'id' | 'folderId'>,
  C extends Pick<Card, 'setId'>,
>(folders: F[], sets: S[], cards: C[]): { folders: F[]; sets: S[]; cards: C[] } {
  const archived = new Set(folders.filter((folder) => folder.archivedAt).map((folder) => folder.id));
  if (!archived.size) return { folders, sets, cards };
  const hiddenSets = new Set(sets.filter((set) => set.folderId && archived.has(set.folderId)).map((set) => set.id));
  return {
    folders: folders.filter((folder) => !archived.has(folder.id)),
    sets: hiddenSets.size ? sets.filter((set) => !hiddenSets.has(set.id)) : sets,
    cards: hiddenSets.size ? cards.filter((card) => !hiddenSets.has(card.setId)) : cards,
  };
}
