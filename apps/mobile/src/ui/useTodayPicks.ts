import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { markTodayDone, refreshTodayPicks, type TodayBundleKind, type TodayPicks } from '@flashcards/types';
import { cardListItems } from '../core/content';
import type { Card } from '../core/types';
import { store, useStore } from '../platform/runtime';
import { showError } from './kit';
import { useActiveLibrary } from './useActiveLibrary';

const hasListItems = (card: Card) => cardListItems(card).length > 0;

/**
 * Today's bundles for this account on this device. Null until the store is loaded, so an early,
 * empty pick is never saved. Checks the date again whenever the app comes back to the foreground.
 */
export function useTodayPicks(): { picks: TodayPicks | null; markDone: (kind: TodayBundleKind, day: string) => void } {
  const { ready, preferences } = useStore();
  const { cards, sets } = useActiveLibrary();
  const saved = preferences.today;
  const [activeAt, setActiveAt] = useState(() => Date.now());
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setActiveAt(Date.now());
    });
    return () => subscription.remove();
  }, []);
  const picks = useMemo(
    () => (ready ? refreshTodayPicks(saved, cards, sets, hasListItems, Date.now()) : null),
    // activeAt re-checks the date after the app was in the background.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, saved, cards, sets, activeAt],
  );
  useEffect(() => {
    if (picks && picks !== saved) void store.setPreferences({ today: picks }).catch(showError);
  }, [picks, saved]);
  const markDone = useCallback((kind: TodayBundleKind, day: string) => {
    const current = store.getState().preferences.today;
    if (!current) return;
    const next = markTodayDone(current, kind, day);
    if (next !== current) void store.setPreferences({ today: next }).catch(showError);
  }, []);
  return { picks, markDone };
}
