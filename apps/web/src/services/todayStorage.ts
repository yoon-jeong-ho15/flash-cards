import { isTodayPicks, type TodayPicks } from '@flashcards/types';

/** Today's cards live on this device only, one entry per account (same naming as the account cache). */
export const todayStorageKey = (uid?: string) => `flashcards_today_v3:${uid ? `user:${uid}` : 'guest'}`;

/** The saved picks, or undefined when missing, unreadable or of another shape. */
export function loadTodayPicks(uid?: string): TodayPicks | undefined {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(todayStorageKey(uid)) ?? 'null');
    return isTodayPicks(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** Returns false when the browser could not store the picks. They then stay in memory for this visit only. */
export function saveTodayPicks(uid: string | undefined, picks: TodayPicks): boolean {
  try {
    localStorage.setItem(todayStorageKey(uid), JSON.stringify(picks));
    return true;
  } catch {
    return false;
  }
}
