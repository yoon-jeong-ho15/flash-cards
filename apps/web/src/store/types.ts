import { Card, CardSet, QuizAnswer, Folder, UserProfile } from '../types';

export type SyncStatus = 'pending' | 'synced' | 'syncing' | 'offline' | 'error';
export type WriteState = 'unsent' | 'attempted' | 'existing';

export interface PendingSync {
  folderIds: string[];
  setIds: string[];
  cardIds: string[];
  /**
   * Subset of cardIds sent as progress-only (familiarity) writes. The historical
   * name is kept so queues already stored on devices still load. Older snapshots
   * omit this and retain full writes.
   */
  learnedOnlyCardIds?: string[];
  /**
   * Cards whose score this device changed since its last confirmed write. A full
   * write carries familiarity/familiarityAt only for these, so a content edit never
   * overwrites a score recorded on another device. Older snapshots omit this.
   */
  progressChangedCardIds?: string[];
  /** Revision of the latest non-progress edit for cards queued as full writes. */
  cardContentVersions?: Record<string, number>;
  /** Keyed by collection:id. An absent entry in a legacy queue is unknown. */
  /** Progress was committed; refresh cached inline images before migrating them. */
  refreshImageCardIds?: string[];
  writeStates?: Record<string, WriteState>;
  deletedFolderIds: string[];
  deletedSetIds: string[];
  deletedCardIds: string[];
}

export const EMPTY_PENDING_SYNC: PendingSync = {
  folderIds: [],
  setIds: [],
  cardIds: [],
  deletedFolderIds: [],
  deletedSetIds: [],
  deletedCardIds: [],
};

export interface AuthSlice {
  user: UserProfile | null;
  isAuthInitialized: boolean;
  authError: string | null;
  setUser: (user: UserProfile | null) => void;
  setAuthError: (error: string | null) => void;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  resetUserData: () => void;
}

export type AccountData = Pick<FlashcardStoreState, 'folders' | 'sets' | 'cards'>;
export interface SyncSlice {
  isInitialSyncComplete: boolean;
  sessionVersion: number;
  mutationRevision: number;
  pendingVersions: Record<string, number>;
  /** `afterSave` runs once the change is stored, still inside the account's lock. It must not throw. */
  applyChanges: (change: (state: FlashcardStoreState) => Partial<AccountData>, cardChange?: 'progress', afterSave?: () => void) => Promise<void>;
  refreshAccount: () => Promise<void>;
  storageError: string | null;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  syncError: string | null;
  pendingSync: PendingSync;
  initCloudSync: () => Promise<void>;
  flushPendingSync: () => Promise<void>;
  /** Looks whether another device went on with today's list, and reads the account again only if it did. */
  checkToday: () => Promise<void>;
  /** Goes up when today's stored list was changed by another device. */
  todayVersion: number;
  /** Goes up when the stored study log changed, here or in another tab. */
  studyLogVersion: number;
  refreshStudyLog: () => void;
  setSyncStatus: (status: SyncStatus) => void;
}

export interface FolderSlice {
  folders: Folder[];
  addFolder: (title: string, description?: string, amounts?: Pick<Folder, 'dailyNew' | 'dailyReview'>) => Promise<string>;
  updateFolder: (id: string, updates: Partial<Pick<Folder, 'title' | 'description' | 'dailyNew' | 'dailyReview'>>) => Promise<void>;
  deleteFolder: (id: string, deleteContainedSets?: boolean) => Promise<void>;
  /** Archiving hides the folder and its sets from the library and today's study; nothing is deleted. */
  setFolderArchived: (id: string, archived: boolean) => Promise<void>;
}

export interface SetSlice {
  sets: CardSet[];
  addSet: (
    setData: { title: string; description?: string; folderId?: string | null },
    initialCards?: Array<{
      termRichText: string;
      definitionRichText: string;
      frontImageUrl?: string;
      backImageUrl?: string;
      imageUrl?: string;
    }>
  ) => Promise<string>;
  updateSet: (id: string, updates: Partial<Pick<CardSet, 'title' | 'description' | 'folderId'>>) => Promise<void>;
  deleteSet: (id: string) => Promise<void>;
  moveSet: (setId: string, folderId: string | null) => Promise<void>;
}

export interface SetEditBase {
  set?: CardSet;
  cards: Card[];
}

export interface CardSlice {
  cards: Card[];
  addCard: (cardData: Omit<Card, 'id' | 'contentVersion'>) => Promise<string>;
  updateCard: (id: string, updates: Partial<Omit<Card, 'id' | 'setId' | 'contentVersion'>>) => Promise<void>;
  deleteCard: (id: string) => Promise<void>;
  saveSetWithCards: (
    setId: string | null,
    setData: { title: string; description?: string; folderId?: string | null },
    cardsData: Array<{
      id?: string;
      order?: number;
      termRichText: string;
      definitionRichText: string;
      frontImageUrl?: string;
      backImageUrl?: string;
      imageUrl?: string;
      familiarity?: number;
      familiarityAt?: number;
    }>,
    base?: SetEditBase
  ) => Promise<string>;
  /** Applies one quiz answer to the card's FSRS memory. A missing card is left alone. */
  recordReview: (id: string, answer: QuizAnswer) => Promise<void>;
  resetSetProgress: (setId: string) => Promise<void>;
}

export type FlashcardStoreState = AuthSlice & SyncSlice & FolderSlice & SetSlice & CardSlice;
