import { useMemo } from 'react';
import { todayGroups, type TodayGroup } from '@flashcards/types';
import { sortSets } from '@flashcards/shared';
import { useStore } from '../platform/runtime';
import { useActiveLibrary } from './useActiveLibrary';

/** The active cards per folder, in the user's folder order: what today's study and the folder progress list. */
export function useFolderGroups(): TodayGroup[] {
  const { folders, sets, cards } = useActiveLibrary();
  const folderSort = useStore().preferences.folderSort || 'date-desc';
  return useMemo(() => todayGroups(sortSets(folders, folderSort), sets, cards), [folders, folderSort, sets, cards]);
}
