import { useEffect, useState } from 'react';

/**
 * One fixed `now` for a screen visit, so every card is judged at the same moment and memoized cards
 * stay stable between renders. It moves on only when the page becomes visible again.
 */
export function useScreenNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onVisible = () => {
      if (document.visibilityState !== 'hidden') setNow(Date.now());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  return now;
}
