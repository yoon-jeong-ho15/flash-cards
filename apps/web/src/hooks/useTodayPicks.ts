import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  drawMore, markTodayDone, refreshTodayPicks, todayGroups,
  type MoreKind, type TodayBundleKind, type TodayGroup, type TodayPicks,
} from '@flashcards/types';
import { hasListItems, sortSets } from '@flashcards/shared';
import { useFlashcardStore } from '../store/useFlashcardStore';
import { useActiveLibrary } from './useActiveLibrary';
import { useSetSortPreference } from './useSetSortPreference';
import { loadExamPlan } from '../services/examPlanStorage';
import { loadTodayPicks, saveTodayPicks } from '../services/todayStorage';

/** 'none': nothing to add, or the day changed. 'failed': the browser could not store the cards. */
export type MoreResult = 'ready' | 'none' | 'failed';

/**
 * Today's cards per folder for the signed-in account (or guest). Null until cards are loaded, so an early,
 * empty pick is never stored. Checks the date again whenever the tab comes back into view.
 */
export function useTodayPicks(): {
  picks: TodayPicks | null;
  groups: TodayGroup[];
  markDone: (group: string, kind: TodayBundleKind, day: string) => void;
  /** Picks the next extra cards of a folder and stores them, ready for the quiz screen. */
  addMore: (group: string, kind: MoreKind) => MoreResult;
} {
  const ready = useFlashcardStore((state) => state.isAuthInitialized && (!state.user || state.isInitialSyncComplete));
  const uid = useFlashcardStore((state) => state.user?.uid);
  const { folders, sets, cards } = useActiveLibrary();
  const [folderSort] = useSetSortPreference('flashcard_folder_sort');
  const groups = useMemo(() => todayGroups(sortSets(folders, folderSort), sets, cards), [folders, folderSort, sets, cards]);
  const [picks, setPicks] = useState<TodayPicks | null>(null);
  const [visibleAt, setVisibleAt] = useState(0);

  useEffect(() => {
    if (!ready) {
      setPicks(null);
      return;
    }
    const saved = loadTodayPicks(uid);
    const next = refreshTodayPicks(saved, groups, hasListItems, Date.now(), loadExamPlan(uid));
    if (next !== saved) saveTodayPicks(uid, next);
    setPicks(next);
  }, [ready, uid, groups, visibleAt]);

  useEffect(() => {
    const onVisible = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') setVisibleAt(Date.now());
    };
    window.addEventListener('focus', onVisible);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onVisible);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const markDone = useCallback((group: string, kind: TodayBundleKind, day: string) => {
    const saved = loadTodayPicks(uid);
    if (!saved) return;
    const next = markTodayDone(saved, group, kind, day);
    if (next === saved) return;
    saveTodayPicks(uid, next);
    setPicks(next);
  }, [uid]);

  const addMore = useCallback((key: string, kind: MoreKind): MoreResult => {
    const saved = loadTodayPicks(uid) ?? picks;
    const group = groups.find((item) => item.key === key);
    const next = saved && group ? drawMore(saved, group, kind, cards, Date.now()) : null;
    if (!next) {
      setVisibleAt(Date.now());
      return 'none';
    }
    if (next === saved) return 'ready';
    if (!saveTodayPicks(uid, next)) return 'failed';
    setPicks(next);
    return 'ready';
  }, [uid, picks, groups, cards]);

  return { picks, groups, markDone, addMore };
}
