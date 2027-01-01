import { sameStudyDays, type StudyDays } from '@flashcards/types';

/** The time one account stays signed in. */
export interface AccountSession {
  uid: string;
  /** False once the account changed. */
  active: () => boolean;
}

export interface StudyLogSenderOptions {
  canSend: () => boolean;
  /** Another value (by `===`) whenever the log stored on this device changed. */
  versionOf: (uid: string) => unknown;
  /** The days of the log stored on this device. */
  daysOf: (uid: string) => StudyDays;
  /** Merges `days` with the account's and returns the outcome. */
  send: (uid: string, days: StudyDays) => Promise<StudyDays | undefined> | undefined;
  /** Adds the account's days to the stored log. Must leave it alone once the session is over. */
  merge: (session: AccountSession, shared: StudyDays) => Promise<void>;
}

/** What is known about one session's log. */
interface Sending {
  session: AccountSession;
  /** The version last offered to the cloud; a different one still has to go. */
  offered: unknown;
  /** Set by a cloud read: other devices may have added to the log. */
  isCheckRequested: boolean;
  isRunning: boolean;
}

/** Shares the study log beside the card sync, so a slow answer holds up nothing else. Used by both apps. */
export function createStudyLogSender({ canSend, versionOf, daysOf, send, merge }: StudyLogSenderOptions) {
  let current: Sending | undefined;
  // A new session starts afresh; a sender of an earlier one only waits for its last answer.
  const sendingOf = (session: AccountSession): Sending => {
    if (!current?.session.active()) current = { session, offered: undefined, isCheckRequested: false, isRunning: false };
    return current;
  };

  /** A failure is no sync error: the next answer or cloud read tries again. */
  const sendOnce = async (sending: Sending) => {
    const { session } = sending;
    const { uid } = session;
    // Read before the days: another tab saving in between then only causes one more round.
    sending.offered = versionOf(uid);
    sending.isCheckRequested = false;
    try {
      const shared = await send(uid, daysOf(uid));
      if (!shared || !session.active()) return;
      await merge(session, shared);
      if (!session.active()) return;
      const latest = versionOf(uid);
      if (sameStudyDays(daysOf(uid), shared)) sending.offered = latest;
    } catch (error) {
      console.warn('Failed to share the study log', error);
    }
  };

  return {
    /** Makes the next `send` ask the cloud even when nothing changed here. */
    requestCheck(session: AccountSession): void {
      sendingOf(session).isCheckRequested = true;
    },

    /** Sends the log until it is up to date. A run on its way picks up what changes meanwhile. */
    async send(session: AccountSession): Promise<void> {
      const sending = sendingOf(session);
      if (sending.isRunning) return;
      sending.isRunning = true;
      while (session.active() && canSend() && (sending.isCheckRequested || versionOf(session.uid) !== sending.offered)) {
        await sendOnce(sending);
      }
      sending.isRunning = false;
    },
  };
}
