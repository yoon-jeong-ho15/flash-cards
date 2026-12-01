import { useSyncExternalStore } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';

const KEY = 'flashcard_theme';
const listeners = new Set<() => void>();
const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

const read = (): ThemePreference => {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
};

let preference = read();

const isDark = () => preference === 'dark' || (preference === 'system' && Boolean(media?.matches));

/** Applies the theme class and browser chrome color; index.html runs the same check before first paint. */
const apply = () => {
  const dark = isDark();
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111113' : '#F6F6F4');
  listeners.forEach((listener) => listener());
};

media?.addEventListener('change', () => {
  if (preference === 'system') apply();
});
window.addEventListener('storage', (event) => {
  if (event.key !== KEY) return;
  preference = read();
  apply();
});

export function setThemePreference(next: ThemePreference) {
  preference = next;
  try {
    if (next === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
  } catch {
    // The choice still applies for this visit.
  }
  apply();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useTheme() {
  const current = useSyncExternalStore(subscribe, () => preference);
  const dark = useSyncExternalStore(subscribe, isDark);
  return { preference: current, dark, setPreference: setThemePreference };
}

apply();
