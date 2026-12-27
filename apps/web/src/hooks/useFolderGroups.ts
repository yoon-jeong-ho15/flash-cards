import { useMemo } from 'react';
import { todayGroups, type TodayGroup } from '@flashcards/types';
import { sortSets } from '@flashcards/shared';
import { useActiveLibrary } from './useActiveLibrary';
import { useSetSortPreference } from './useSetSortPreference';

/** The active cards per folder, in the user's folder order: what today's study and the folder progress list. */
export function useFolderGroups(): TodayGroup[] {
  const { folders, sets, cards } = useActiveLibrary();
  const [folderSort] = useSetSortPreference('flashcard_folder_sort');
  return useMemo(() => todayGroups(sortSets(folders, folderSort), sets, cards), [folders, folderSort, sets, cards]);
}
