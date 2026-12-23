import type { Card } from './models.ts';

/** Result of a single Firestore operation within a larger sync pass. */
export type SyncWriteResult =
  | { key: string; outcome: 'written'; contentVersion?: string }
  | { key: string; outcome: 'missing' | 'not-sent' }
  | { key: string; outcome: 'conflict'; serverCard: Card };
export type RecordSyncWrites = (results: SyncWriteResult[]) => Promise<void>;

export interface MissingCardSyncInput {
  sameRevision: boolean;
  currentProgressOnly: boolean;
}

export type MissingCardSyncDecision = 'remove' | 'preserve-copy';

/**
 * Decides whether a remotely missing card should be removed locally or preserved as a new unsent copy.
 * `currentProgressOnly` means the card is queued as a progress-only write.
 */
export function decideMissingCardSync({
  sameRevision,
  currentProgressOnly,
}: MissingCardSyncInput): MissingCardSyncDecision {
  return sameRevision || currentProgressOnly ? 'remove' : 'preserve-copy';
}

export interface ProgressOnlyFollowUpInput {
  sameRevision: boolean;
  sentProgressOnly: boolean;
  currentProgressOnly: boolean;
  sentRevision?: number;
  sentContentRevision?: number;
  currentRevision?: number;
  currentContentRevision?: number;
}

/**
 * Decides whether a card changed during a confirmed body write only needs a progress-only follow-up
 * (its memory state), not another full write.
 */
export function needsOnlyProgressFollowUp({
  sameRevision,
  sentProgressOnly,
  currentProgressOnly,
  sentRevision,
  sentContentRevision,
  currentRevision,
  currentContentRevision,
}: ProgressOnlyFollowUpInput): boolean {
  if (sameRevision || sentProgressOnly || currentProgressOnly) return false;
  const sentContent = sentContentRevision ?? sentRevision;
  const currentContent = currentContentRevision ?? currentRevision;
  return sentContent !== undefined && currentContent === sentContent;
}
