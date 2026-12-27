import { useEffect, useState } from 'react';
import { localDay } from '@flashcards/types';

/**
 * One fixed `now` for a screen visit, so every card is judged at the same moment and memoized cards
 * stay stable between renders. It moves on only when the page becomes visible again.
 * With `followsDay` it also moves on, within a minute, when a new day starts while the screen is open.
 */
export function useScreenNow(followsDay = false): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onVisible = () => {
      if (document.visibilityState !== 'hidden') setNow(Date.now());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  useEffect(() => {
    if (!followsDay) return undefined;
    // Looks at the clock instead of waiting for midnight: a timer that long runs late after the device slept.
    const timer = setInterval(() => {
      setNow((shown) => (localDay(shown) === localDay(Date.now()) ? shown : Date.now()));
    }, 60_000);
    return () => clearInterval(timer);
  }, [followsDay]);
  return now;
}
