import { TODAY_BUNDLES, isTodayBundleKind, type TodayPicks } from '@flashcards/types';

/** Today's bundles live on this device only, one entry per account (same naming as the account cache). */
export const todayStorageKey = (uid?: string) => `flashcards_today_v1:${uid ? `user:${uid}` : 'guest'}`;

const isIdList = (value: unknown): value is string[] => Array.isArray(value) && value.every((id) => typeof id === 'string');

function isTodayPicks(value: unknown): value is TodayPicks {
  if (!value || typeof value !== 'object') return false;
  const { day, bundles, done } = value as Partial<TodayPicks>;
  return typeof day === 'string' &&
    !!bundles && typeof bundles === 'object' && TODAY_BUNDLES.every((kind) => isIdList(bundles[kind])) &&
    Array.isArray(done) && done.every(isTodayBundleKind);
}

/** The saved picks, or undefined when missing, unreadable or of another shape. */
export function loadTodayPicks(uid?: string): TodayPicks | undefined {
  try {
    const raw = localStorage.getItem(todayStorageKey(uid));
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    return isTodayPicks(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function saveTodayPicks(uid: string | undefined, picks: TodayPicks): void {
  try {
    localStorage.setItem(todayStorageKey(uid), JSON.stringify(picks));
  } catch {
    // Picks stay in memory for this visit; tomorrow's pick does not need them.
  }
}
