import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

/**
 * One fixed `now` for a screen visit, so every card is judged at the same moment and memoized rows
 * stay stable between renders. It moves on when the screen regains focus or the app returns to the foreground.
 */
export function useScreenNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(Date.now());
    });
    return () => subscription.remove();
  }, []);
  const mounted = useRef(false);
  useFocusEffect(useCallback(() => {
    // The first focus is the visit that just started, which already has its `now`.
    if (mounted.current) setNow(Date.now());
    mounted.current = true;
  }, []));
  return now;
}
