import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import {
  drawMore, examPlanFromStored, isTodayPicks, markTodayDone, refreshTodayPicks, todayGroups,
  type MoreKind, type TodayBundleKind, type TodayGroup, type TodayPicks,
} from '@flashcards/types';
import { hasListItems, sortSets } from '@flashcards/shared';
import { store, useStore } from '../platform/runtime';
import { showError } from './kit';
import { useActiveLibrary } from './useActiveLibrary';

/**
 * Today's cards per folder for this account on this device. Null until the store is loaded, so an early,
 * empty pick is never saved. Checks the date again whenever the app comes back to the foreground.
 */
export function useTodayPicks(): {
  picks: TodayPicks | null;
  groups: TodayGroup[];
  markDone: (group: string, kind: TodayBundleKind, day: string) => void;
  /** Picks the next extra cards of a folder and saves them. False when there is nothing to add. */
  addMore: (group: string, kind: MoreKind) => Promise<boolean>;
} {
  const { ready, preferences } = useStore();
  const { folders, sets, cards } = useActiveLibrary();
  const folderSort = preferences.folderSort || 'date-desc';
  const groups = useMemo(() => todayGroups(sortSets(folders, folderSort), sets, cards), [folders, folderSort, sets, cards]);
  // Picks saved before folders had their own are dropped and picked again.
  const saved = isTodayPicks(preferences.today) ? preferences.today : undefined;
  const [activeAt, setActiveAt] = useState(() => Date.now());
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setActiveAt(Date.now());
    });
    return () => subscription.remove();
  }, []);
  const picks = useMemo(
    () => (ready ? refreshTodayPicks(saved, groups, hasListItems, Date.now(), examPlanFromStored(preferences.examPlan)) : null),
    // activeAt re-checks the date after the app was in the background. The plan only shapes a new day's picks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, saved, groups, activeAt],
  );
  useEffect(() => {
    if (!picks || picks === saved) return;
    void store.setPreferences({ today: picks }).catch(showError);
  }, [picks, saved]);
  const markDone = useCallback((group: string, kind: TodayBundleKind, day: string) => {
    const current = store.getState().preferences.today;
    if (!isTodayPicks(current)) return;
    const next = markTodayDone(current, group, kind, day);
    if (next !== current) void store.setPreferences({ today: next }).catch(showError);
  }, []);
  const addMore = useCallback(async (key: string, kind: MoreKind) => {
    const current = store.getState().preferences.today;
    const group = groups.find((item) => item.key === key);
    const next = isTodayPicks(current) && group ? drawMore(current, group, kind, cards, Date.now()) : null;
    if (!next) {
      setActiveAt(Date.now());
      return false;
    }
    if (next !== current) await store.setPreferences({ today: next });
    return true;
  }, [groups, cards]);
  return { picks, groups, markDone, addMore };
}
