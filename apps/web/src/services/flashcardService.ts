import { createCloudSync, sortCards, type CloudWrite } from '@flashcards/shared';
import type { RecordSyncWrites } from '@flashcards/types';
import {
  collection, deleteDoc, deleteField, doc, documentId, getDocsFromServer, query, runTransaction, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { db, auth, isFirebaseConfigured } from '../lib/firebase';
import type { Card } from '../types';
import type { AccountData, PendingSync } from '../store/types';
import { collections } from '../store/syncQueue';

const cloud = createCloudSync({
  sdk: { collection, deleteDoc, deleteField, doc, documentId, getDocsFromServer, query, runTransaction, updateDoc, where, writeBatch },
  db: () => db,
  currentUid: () => auth?.currentUser?.uid,
  randomUUID: () => crypto.randomUUID(),
});

/** The queue's changes, read from the latest snapshot. */
function queuedWrites(snapshot: AccountData & { pendingSync: PendingSync }): CloudWrite[] {
  const { pendingSync } = snapshot;
  const progressOnly = new Set(pendingSync.learnedOnlyCardIds);
  const progressChanged = new Set(pendingSync.progressChangedCardIds);
  const folderIds = new Set(pendingSync.folderIds);
  const setIds = new Set(pendingSync.setIds);
  const cardIds = new Set(pendingSync.cardIds);
  return [
    ...collections.flatMap(([kind, , deletes]) => pendingSync[deletes].map((id): CloudWrite => ({ type: 'delete', kind, id }))),
    ...snapshot.folders.filter(({ id }) => folderIds.has(id)).map((item): CloudWrite => ({ type: 'set', kind: 'folders', item })),
    ...snapshot.sets.filter(({ id }) => setIds.has(id)).map((item): CloudWrite => ({ type: 'set', kind: 'sets', item })),
    ...snapshot.cards.filter(({ id }) => cardIds.has(id)).map((card): CloudWrite => progressOnly.has(card.id)
      ? { type: 'progress', card }
      : { type: 'set', kind: 'cards', item: card, progressChanged: progressChanged.has(card.id) }),
  ];
}

export const flashcardService = {
  waitForWrites: cloud.waitForWrites,
  syncToday: cloud.syncToday,
  syncStudyLog: cloud.syncStudyLog,

  async commitChanges(snapshot: AccountData & { pendingSync: PendingSync }, userId: string,
    active: () => boolean, record?: RecordSyncWrites): Promise<string[]> {
    if (!db || !isFirebaseConfigured) throw new Error('Firebase is unavailable');
    return cloud.commit(userId, queuedWrites(snapshot), { active, record });
  },

  /**
   * Firebase Firestore로부터 현재 사용자의 모든 폴더, 세트, 카드 데이터를 조회합니다.
   */
  async fetchAllData(userId: string): Promise<AccountData> {
    if (!db || !isFirebaseConfigured || !userId) throw new Error('Firebase is unavailable');
    try {
      const { folders, sets, cards } = await cloud.fetchAll(userId);
      // An empty description is undefined here, as the store saves it; otherwise the set editor
      // would take the first pull after a save for a change made elsewhere.
      for (const item of [...folders, ...sets]) item.description ||= undefined;
      folders.sort((a, b) => b.createdAt - a.createdAt);
      sets.sort((a, b) => b.updatedAt - a.updatedAt);
      // A card saved without an order gets its position in the set.
      const cardsBySet = new Map<string, Card[]>(sets.map((s) => [s.id, []]));
      for (const card of cards) cardsBySet.get(card.setId)?.push(card);
      return {
        folders,
        sets,
        cards: [...cardsBySet.values()].flatMap((list) =>
          sortCards(list).map((card, index) => (card.order === undefined ? { ...card, order: index } : card))
        ),
      };
    } catch (err) {
      console.error('Firebase Firestore 데이터 조회 실패:', err);
      throw err;
    }
  },
};
