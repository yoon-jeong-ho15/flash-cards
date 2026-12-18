import { isReviewPicks, type ReviewPicks } from '@flashcards/types';

/** Today's review picks live on this device only, one entry per account (same naming as the account cache). */
export const todayStorageKey = (uid?: string) => `flashcards_today_v2:${uid ? `user:${uid}` : 'guest'}`;

/** The saved picks, or undefined when missing, unreadable or of another shape (old bundle kinds included). */
export function loadTodayPicks(uid?: string): ReviewPicks | undefined {
  try {
    const raw = localStorage.getItem(todayStorageKey(uid));
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    return isReviewPicks(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function saveTodayPicks(uid: string | undefined, picks: ReviewPicks): void {
  try {
    localStorage.setItem(todayStorageKey(uid), JSON.stringify(picks));
  } catch {
    // Picks stay in memory for this visit; tomorrow's pick does not need them.
  }
}
