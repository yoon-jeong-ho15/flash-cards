import { isTodayPicks, mergeTodayPicks, sameTodayPicks, type TodayPicks } from '@flashcards/types';

/** Today's cards, one entry per account (same naming as the account cache). The sync shares them between devices. */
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

/** The stored text, to tell whether anything changed since the last look. */
export function todayStorageText(uid?: string): string | null {
  try {
    return localStorage.getItem(todayStorageKey(uid));
  } catch {
    return null;
  }
}

/** Merges the cloud's list into the stored one. `changed`: the stored list was another; `agreed`: it now equals the cloud's. */
export function mergeIntoStoredPicks(uid: string, shared: TodayPicks): { changed: boolean; agreed: boolean } {
  const kept = loadTodayPicks(uid);
  const next = mergeTodayPicks(kept, shared);
  return { changed: next !== kept && saveTodayPicks(uid, next), agreed: sameTodayPicks(next, shared) };
}
