import {
  mergeStudyDays, recordStudyAnswer, sameStudyDays, studyLogFromStored,
  type QuizAnswer, type StudyDays, type StudyLog,
} from '@flashcards/types';

/**
 * Cards answered per day, one entry per account (same naming as the account cache). Kept apart from the account's
 * data, because a tab still running older code would drop it there on its next save.
 */
export const studyLogStorageKey = (uid?: string) => `flashcards_study_log_v1:${uid ? `user:${uid}` : 'guest'}`;

/** The saved log, or undefined when missing or unreadable. */
export function loadStudyLog(uid?: string): StudyLog | undefined {
  try {
    return studyLogFromStored(JSON.parse(localStorage.getItem(studyLogStorageKey(uid)) ?? 'null'));
  } catch {
    return undefined;
  }
}

/** The stored text, to tell whether anything changed since the last look. */
export function studyLogText(uid?: string): string | null {
  try {
    return localStorage.getItem(studyLogStorageKey(uid));
  } catch {
    return null;
  }
}

/** A log that could not be stored loses this change only; the cards are not affected. */
function save(uid: string | undefined, log: StudyLog): boolean {
  try {
    localStorage.setItem(studyLogStorageKey(uid), JSON.stringify(log));
    return true;
  } catch (error) {
    console.warn('Failed to store the study log', error);
    return false;
  }
}

const newDevice = () => crypto.randomUUID();

// Both writers read, change and write in one go, so they must hold the account's 'data' lock.

/** Counts one answer. Returns false when the browser could not store it. */
export const recordStoredAnswer = (uid: string | undefined, answer: QuizAnswer, now: number): boolean =>
  save(uid, recordStudyAnswer(loadStudyLog(uid), answer, now, newDevice));

/** Merges the cloud's days into the stored log. `changed`: the stored log was another; `agreed`: it now equals the cloud's. */
export function mergeIntoStoredStudyLog(uid: string, shared: StudyDays): { changed: boolean; agreed: boolean } {
  const kept = loadStudyLog(uid);
  const keptDays = kept?.days ?? {};
  const days = mergeStudyDays(keptDays, shared);
  const changed = days !== keptDays && save(uid, { device: kept?.device ?? newDevice(), days });
  return { changed, agreed: sameStudyDays(days, shared) };
}
