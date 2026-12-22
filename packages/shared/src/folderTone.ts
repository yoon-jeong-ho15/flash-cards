import type { Folder } from '@flashcards/types';

/** Folder colors, by the keys stored in `Folder.color`. Each app defines its own shades for them. */
export const folderToneKeys = ['slate', 'blue', 'teal', 'sage', 'sand', 'clay', 'rose', 'mauve'] as const;
export type FolderTone = (typeof folderToneKeys)[number];

/** The neutral tone of cards outside every folder; never given to a folder automatically. */
export const NEUTRAL_TONE: FolderTone = 'slate';

/** Ordered so that folders created one after another look clearly different. */
const automaticTones: FolderTone[] = ['blue', 'clay', 'sage', 'mauve', 'sand', 'rose', 'teal'];

const isFolderTone = (value?: string): value is FolderTone => (folderToneKeys as readonly string[]).includes(value ?? '');

/**
 * A tone per folder id: the color chosen for the folder, or else the next one no other folder uses.
 * Goes by creation date, so sorting the list or adding a folder never changes the colors.
 */
export function folderTones(folders: Pick<Folder, 'id' | 'color' | 'createdAt'>[]): Map<string, FolderTone> {
  const tones = new Map<string, FolderTone>();
  for (const { id, color } of folders) if (isFolderTone(color)) tones.set(id, color);
  const chosen = new Set(tones.values());
  const free = automaticTones.filter((tone) => !chosen.has(tone));
  const pool = free.length ? free : automaticTones;
  folders
    .filter(({ id }) => !tones.has(id))
    .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
    .forEach(({ id }, index) => tones.set(id, pool[index % pool.length]));
  return tones;
}
