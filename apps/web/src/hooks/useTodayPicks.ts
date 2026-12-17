import { useCallback, useEffect, useState } from 'react';
import { markTodayDone, refreshTodayPicks, type Card, type TodayBundleKind, type TodayPicks } from '@flashcards/types';
import { useFlashcardStore } from '../store/useFlashcardStore';
import { loadTodayPicks, saveTodayPicks } from '../services/todayStorage';
import { cardListItems } from '../utils/search';

const hasListItems = (card: Card) => cardListItems(card).length > 0;

/**
 * Today's bundles for the signed-in account (or guest). Null until cards are loaded, so an early,
 * empty pick is never stored. Checks the date again whenever the tab comes back into view.
 */
export function useTodayPicks(): { picks: TodayPicks | null; markDone: (kind: TodayBundleKind, day: string) => void } {
  const ready = useFlashcardStore((state) => state.isAuthInitialized && (!state.user || state.isInitialSyncComplete));
  const uid = useFlashcardStore((state) => state.user?.uid);
  const cards = useFlashcardStore((state) => state.cards);
  const sets = useFlashcardStore((state) => state.sets);
  const [picks, setPicks] = useState<TodayPicks | null>(null);
  const [visibleAt, setVisibleAt] = useState(0);

  useEffect(() => {
    if (!ready) {
      setPicks(null);
      return;
    }
    const saved = loadTodayPicks(uid);
    const next = refreshTodayPicks(saved, cards, sets, hasListItems, Date.now());
    if (next !== saved) saveTodayPicks(uid, next);
    setPicks(next);
  }, [ready, uid, cards, sets, visibleAt]);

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

  const markDone = useCallback((kind: TodayBundleKind, day: string) => {
    const saved = loadTodayPicks(uid);
    if (!saved) return;
    const next = markTodayDone(saved, kind, day);
    if (next === saved) return;
    saveTodayPicks(uid, next);
    setPicks(next);
  }, [uid]);

  return { picks, markDone };
}
