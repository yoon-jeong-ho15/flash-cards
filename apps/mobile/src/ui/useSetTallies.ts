import { useMemo } from 'react';
import { setTallies } from '../core/content';
import { useStore } from '../platform/runtime';

/** Per-set card count, familiar count and average score, recomputed only when the cards change. */
export function useSetTallies() {
  const { cards } = useStore();
  return useMemo(() => setTallies(cards), [cards]);
}
