import { useMemo } from 'react';
import { setTallies } from '../core/content';
import { useStore } from '../platform/runtime';

/** Per-set tallies (cards, new cards, remembered cards, average recall) at the screen's `now`. */
export function useSetTallies(now: number) {
  const { cards } = useStore();
  return useMemo(() => setTallies(cards, now), [cards, now]);
}
