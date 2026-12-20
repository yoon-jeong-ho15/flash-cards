import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { examPlanFromStored, isReviewPicks, markTodayDone, refreshReviewPicks, type ReviewPicks, type TodayBundleKind } from '@flashcards/types';
import { hasListItems } from '@flashcards/shared';
import { store, useStore } from '../platform/runtime';
import { showError } from './kit';
import { useActiveLibrary } from './useActiveLibrary';

/**
 * Today's bundles for this account on this device. Null until the store is loaded, so an early,
 * empty pick is never saved. Checks the date again whenever the app comes back to the foreground.
 */
export function useTodayPicks(): { picks: ReviewPicks | null; markDone: (kind: TodayBundleKind, day: string) => void } {
  const { ready, preferences } = useStore();
  const { cards } = useActiveLibrary();
  // Picks saved by the old bundle kinds are dropped and picked again.
  const saved = isReviewPicks(preferences.today) ? preferences.today : undefined;
  const [activeAt, setActiveAt] = useState(() => Date.now());
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setActiveAt(Date.now());
    });
    return () => subscription.remove();
  }, []);
  const picks = useMemo(
    () => (ready ? refreshReviewPicks(saved, cards, hasListItems, Date.now(), examPlanFromStored(preferences.examPlan)) : null),
    // activeAt re-checks the date after the app was in the background. The plan only shapes a new day's picks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, saved, cards, activeAt],
  );
  useEffect(() => {
    if (!picks || picks === saved) return;
    // Caught up: back to the usual new cards. Only on the day's first pick, so slowing down again later sticks.
    const resumed = picks.rule?.resumed && picks.day !== saved?.day;
    const examPlan = resumed && examPlanFromStored({ ...store.getState().preferences.examPlan, slowNew: undefined });
    void store.setPreferences({ today: picks, ...(examPlan && { examPlan }) }).catch(showError);
  }, [picks, saved]);
  const markDone = useCallback((kind: TodayBundleKind, day: string) => {
    const current = store.getState().preferences.today;
    if (!isReviewPicks(current)) return;
    const next = markTodayDone(current, kind, day);
    if (next !== current) void store.setPreferences({ today: next }).catch(showError);
  }, []);
  return { picks, markDone };
}
