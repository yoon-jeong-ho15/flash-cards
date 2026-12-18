import { useMemo } from 'react';
import { activeLibrary } from '@flashcards/types';
import { useStore } from '../platform/runtime';

/** Folders, sets and cards outside archived folders: what the library, search and today's study show. */
export function useActiveLibrary() {
  const { folders, sets, cards } = useStore();
  return useMemo(() => activeLibrary(folders, sets, cards), [folders, sets, cards]);
}
