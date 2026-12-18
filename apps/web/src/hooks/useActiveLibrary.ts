import { useMemo } from 'react';
import { activeLibrary } from '@flashcards/types';
import { useFlashcardStore } from '../store/useFlashcardStore';

/** Folders, sets and cards outside archived folders: what the library, search and today's study show. */
export function useActiveLibrary() {
  const folders = useFlashcardStore((state) => state.folders);
  const sets = useFlashcardStore((state) => state.sets);
  const cards = useFlashcardStore((state) => state.cards);
  return useMemo(() => activeLibrary(folders, sets, cards), [folders, sets, cards]);
}
