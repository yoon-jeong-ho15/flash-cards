import type { RecordSyncWrites } from '@flashcards/types';
import type { Card, CardMemory, CardSet, Folder, UserProfile, SetSortOption, StudyDays, StudyLog, TodayPicks } from '@flashcards/types';
export type { Card, CardSet, Folder, UserProfile, SetSortOption };

export interface Data { folders: Folder[]; sets: CardSet[]; cards: Card[] }
export type Kind = keyof Data;
export interface Operation {
  kind: Kind;
  id: string;
  revision: number;
  /** Revision of the latest non-progress edit for full card operations. */
  contentRevision?: number;
  deleted: boolean;
  /**
   * Progress-only (familiarity) write. The historical name is kept so outboxes
   * already stored on devices still load.
   */
  learnedOnly?: true;
  /**
   * This device changed the card's score since its last confirmed write. A full
   * write carries familiarity/familiarityAt only then, so a content edit never
   * overwrites a score recorded on another device.
   */
  progressChanged?: true;
  /** Missing on legacy operations, whose first transmission is unknown. */
  writeState?: 'unsent' | 'attempted' | 'existing';
}
export interface Preferences {
  collectionLayout?: 'grid' | 'list';
  mockDataVersion?: number;
  lastStudiedSetId?: string;
  setSort?: SetSortOption;
  folderSetSort?: SetSortOption;
  folderSort?: SetSortOption;
  /** Today's bundles of this account, shared between its devices (see TodayPicks). */
  today?: TodayPicks;
  /** Cards answered per day, added up over this account's devices (see StudyDays). */
  studyLog?: StudyLog;
}
export interface Snapshot extends Data {
  /** Account-local offline originals, keyed by their canonical remote URL. Never sent to Firestore. */
  imageCache?: Record<string, string>;
  /** Uploaded pictures this device has as files: remote URL to file name. Never sent to Firestore. */
  imageNames?: Record<string, string>;
  cardConflicts?: Record<string, Card>;
  revision: number;
  outbox: Record<string, Operation>;
  preferences: Preferences;
}
export type SyncStatus = 'pending' | 'offline' | 'syncing' | 'synced' | 'error';
export interface State extends Snapshot {
  user: UserProfile | null;
  ready: boolean;
  online: boolean;
  status: SyncStatus;
  error: string | null;
  lastSyncedAt: number | null;
  session: number;
}
export interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}
/** Everything an account keeps on this device. Calls run one at a time, in the order they were made. */
export interface AccountStorage {
  /** Rejects if anything stored cannot be read. skippedDrafts: drafts this call could not move from the old storage. */
  load(uid?: string): Promise<{ snapshot: Snapshot; skippedDrafts: number }>;
  /** Writes, all or nothing, the entries whose object differs from `before`, which must be what is stored. */
  save(uid: string | undefined, before: Snapshot, after: Snapshot): Promise<void>;
  /** Removes picture addresses and files nothing uses, and returns the remaining imageNames. */
  cleanImages(uid: string | undefined, snapshot: Snapshot): Promise<Record<string, string>>;
  /** Draft keys name their account, so a draft finished after switching accounts still goes to its own. */
  readDraft(key: string): Promise<Draft | null>;
  writeDraft(key: string, draft: Draft): Promise<void>;
  removeDraft(key: string): Promise<void>;
}
export interface ImageUpload { cardId: string; original: string; url: string }
export interface Transport {
  available: boolean;
  waitForWrites?(): Promise<void>;
  push(uid: string, snapshot: Snapshot, active: () => boolean, onImage?: (image: ImageUpload) => Promise<void>, record?: RecordSyncWrites): Promise<void | string[]>;
  pull(uid: string): Promise<Data>;
  /** Merges this device's list of the day with the account's and returns the outcome. */
  syncToday?(uid: string, day: string, local: TodayPicks | undefined): Promise<TodayPicks | undefined>;
  /** Merges this device's study log with the account's and returns the outcome. */
  syncStudyLog?(uid: string, local: StudyDays): Promise<StudyDays>;
}
/** Progress is read here only for progress updates; saveSet keeps each card's stored progress. */
export type CardInput = Omit<Card, 'id' | 'setId' | 'userId' | 'order' | 'contentVersion' | 'familiarity' | 'familiarityAt' | 'memory'> & {
  id?: string;
  familiarity?: number;
  familiarityAt?: number;
  memory?: CardMemory;
};
export interface SetInput { title: string; description?: string; folderId?: string | null }
export interface Draft { title: string; description: string; folderId: string | null; cards: CardInput[]; savedAt: number }
export const emptySnapshot = (): Snapshot => ({ folders: [], sets: [], cards: [], imageCache: {}, imageNames: {}, cardConflicts: {}, revision: 0, outbox: {}, preferences: {} });
export const accountKey = (uid?: string) => `flashcards_mobile_v2:${uid ? `user:${uid}` : 'guest'}`;
