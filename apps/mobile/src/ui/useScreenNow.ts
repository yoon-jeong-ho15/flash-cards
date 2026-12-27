import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { localDay } from '@flashcards/types';

/**
 * One fixed `now` for a screen visit, so every card is judged at the same moment and memoized rows
 * stay stable between renders. It moves on when the screen regains focus or the app returns to the foreground.
 * With `followsDay` it also moves on, within a minute, when a new day starts while the screen is open.
 */
export function useScreenNow(followsDay = false): number {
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
