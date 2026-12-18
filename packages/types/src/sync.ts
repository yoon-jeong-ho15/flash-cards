import type { Card } from './models.ts';

/** Result of a single Firestore operation within a larger sync pass. */
export type SyncWriteResult =
  | { key: string; outcome: 'written'; contentVersion?: string }
  | { key: string; outcome: 'missing' | 'not-sent' }
  | { key: string; outcome: 'conflict'; serverCard: Card };
export type RecordSyncWrites = (results: SyncWriteResult[]) => Promise<void>;

export interface MissingCardSyncInput {
  sameRevision: boolean;
  currentLearnedOnly: boolean;
}

export type MissingCardSyncDecision = 'remove' | 'preserve-copy';

/**
 * Decides whether a remotely missing card should be removed locally or preserved as a new unsent copy.
 * `currentLearnedOnly` keeps its historical name: it now means the card is queued as a progress-only
 * (familiarity) write.
 */
export function decideMissingCardSync({
  sameRevision,
  currentLearnedOnly,
}: MissingCardSyncInput): MissingCardSyncDecision {
  return sameRevision || currentLearnedOnly ? 'remove' : 'preserve-copy';
}

export interface CardLearnedFollowUpInput {
  sameRevision: boolean;
  sentLearnedOnly: boolean;
  currentLearnedOnly: boolean;
  sentRevision?: number;
  sentContentRevision?: number;
  currentRevision?: number;
  currentContentRevision?: number;
}

/**
 * Decides whether a card changed during a confirmed body write only needs a progress-only follow-up
 * (familiarity/familiarityAt), not another full write. The name and the `*LearnedOnly` inputs keep
 * their historical wording so stored queues and callers stay compatible.
 */
export function shouldPromoteCardToLearnedOnly({
  sameRevision,
  sentLearnedOnly,
  currentLearnedOnly,
  sentRevision,
  sentContentRevision,
  currentRevision,
  currentContentRevision,
}: CardLearnedFollowUpInput): boolean {
  if (sameRevision || sentLearnedOnly || currentLearnedOnly) return false;
  const sentContent = sentContentRevision ?? sentRevision;
  const currentContent = currentContentRevision ?? currentRevision;
  return sentContent !== undefined && currentContent === sentContent;
}
