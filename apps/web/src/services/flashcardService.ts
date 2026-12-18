import { familiarityFromLegacy, memoryFromStored, type RecordSyncWrites, type SyncWriteResult } from '@flashcards/types';
import {
  collection,
  deleteField,
  type DocumentData,
  doc,
  documentId,
  getDocsFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  query,
  where,
  WriteBatch,
} from 'firebase/firestore';
import { db, auth, isFirebaseConfigured } from '../lib/firebase';
import { Card, CardSet, Folder } from '../types';
import { AccountData, PendingSync } from '../store/types';
import { collections } from '../store/syncQueue';
import { bounded, cardDataImages, validateDocument } from './imageSync';

// Wait for acknowledgements in this runtime. The timeout does not cancel a submitted
// Firestore write. Card content also requires a server-checked base version.
let outstandingCommit: Promise<void> = Promise.resolve();
async function commitWrite(write: () => Promise<void>, active: () => boolean): Promise<void> {
  await bounded(outstandingCommit);
  if (!active()) throw new Error('Authentication session changed');
  const work = write();
  outstandingCommit = work.catch(() => {});
  await bounded(work);
}

function commitBatch(batch: WriteBatch, active: () => boolean = () => true) {
  return commitWrite(() => batch.commit(), active);
}

async function writeExisting(name: string, id: string, userId: string, active: () => boolean, write: () => Promise<void>) {
  try {
    await write();
    return true;
  } catch (error) {
    if (!active()) throw new Error('Authentication session changed');
    const code = (error as { code?: string }).code;
    if (code === 'not-found') return false;
    if (code !== 'permission-denied') throw error;

    // Missing documents can also be denied by the ownership rule. Confirm on the server.
    const owned = await getDocsFromServer(query(collection(db!, name), where('userId', '==', userId), where(documentId(), '==', id)));
    if (!active()) throw new Error('Authentication session changed');
    if (!owned.empty) throw error;
    return false;
  }
}

/**
 * Firestore의 WriteBatch 500개 제한을 안전하게 처리하기 위한 청크 커밋 헬퍼
 */
async function commitInBatches(
  operations: Array<(batch: WriteBatch) => void>
): Promise<void> {
  if (!db || operations.length === 0) return;
  const CHUNK_SIZE = 400;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const chunk = operations.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((op) => op(batch));
    await commitBatch(batch);
  }
}

/**
 * 카드를 order 속성(오름차순)으로 정렬하고, 없는 경우 ID(생성시간) 오름차순으로 정렬합니다.
 */
export function sortCardsByOrder(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => {
    if (a.order !== undefined && b.order !== undefined) {
      return a.order - b.order;
    }
    if (a.order !== undefined) return -1;
    if (b.order !== undefined) return 1;
    return a.id.localeCompare(b.id);
  });
}

// A malformed stored memory is dropped, so the card reads from its legacy score or as new.
const withMemory = (value: unknown): Pick<Card, 'memory'> => {
  const memory = memoryFromStored(value);
  return memory ? { memory } : {};
};

function readCard(id: string, data: DocumentData, userId: string): Card {
  return {
    id: data.id || id,
    userId: data.userId || userId,
    setId: data.setId || data.deckId || '',
    order: data.order !== undefined ? Number(data.order) : undefined,
    termRichText: data.termRichText || '',
    definitionRichText: data.definitionRichText || '',
    frontImageUrl: data.frontImageUrl || undefined,
    backImageUrl: data.backImageUrl || data.imageUrl || undefined,
    imageUrl: data.imageUrl || data.backImageUrl || undefined,
    ...familiarityFromLegacy(data),
    ...withMemory(data.memory),
    ...(typeof data.contentVersion === 'string' && { contentVersion: data.contentVersion }),
  };
}

export const flashcardService = {
  waitForWrites: () => bounded(outstandingCommit),
  async commitChanges(snapshot: AccountData & { pendingSync: PendingSync }, userId: string,
    isActive: () => boolean, record?: RecordSyncWrites): Promise<string[]> {
    if (!db || !isFirebaseConfigured) throw new Error('Firebase is unavailable');
    const operations: Array<{
      key: string;
      apply: (batch: WriteBatch) => void;
      card?: { id: string; base: string | null; version: string };
    }> = [];
    const learnedOnlyIds = new Set(snapshot.pendingSync.learnedOnlyCardIds);
    const progressChangedIds = new Set(snapshot.pendingSync.progressChangedCardIds);
    const individualWrites: Array<() => Promise<SyncWriteResult>> = [];
    const missingDeletes: string[] = [];
    const active = () => isActive() && auth?.currentUser?.uid === userId;
    const names = { folders: 'flashcard_folders', sets: 'flashcard_sets', cards: 'flashcard_cards' };
    const notSent = new Set(collections.flatMap(([kind, upserts]) =>
      snapshot.pendingSync[upserts].map(id => `${kind}:${id}`)));
    try {
      for (const [kind, upserts, deletes] of collections) {
        for (const id of snapshot.pendingSync[deletes]) {
          // A missing delete must not reject a batch of unrelated upserts.
          individualWrites.push(async () => {
            const deleted = await writeExisting(names[kind], id, userId, active,
              () => deleteDoc(doc(db!, names[kind], id)));
            if (!deleted) missingDeletes.push(`${kind}:${id}`);
            return { key: `${kind}:${id}`, outcome: deleted ? 'written' : 'missing' };
          });
        }
        const ids = new Set(snapshot.pendingSync[upserts]);
        for (const item of snapshot[kind]) {
          if (!ids.has(item.id)) continue;
          if (kind === 'cards' && learnedOnlyIds.has(item.id)) {
            const { familiarity, familiarityAt, memory } = item as Card;
            // A card with memory sends only that; a queued write from before the update still
            // carries the legacy score fields.
            // A card with no progress at all was reset: clear the server's memory too. Otherwise
            // a stale legacy write must not touch (and so never wipes) newer server memory.
            const reset = !memory && familiarity === undefined && familiarityAt === undefined;
            const payload = memory ? { memory } : {
              ...(reset && { memory: deleteField() }),
              familiarity: familiarity ?? deleteField(),
              familiarityAt: familiarityAt ?? deleteField(),
              learned: deleteField(),
            };
            individualWrites.push(async () => {
              const exists = await writeExisting(names.cards, item.id, userId, active,
                () => updateDoc(doc(db!, names.cards, item.id), payload));
              return { key: `cards:${item.id}`, outcome: exists ? 'written' : 'missing' };
            });
            continue;
          }
          if (kind === 'cards' && cardDataImages(item as Card).length) {
            throw new Error('이미지 업로드가 완료되지 않았습니다. 연결을 확인한 후 다시 동기화해 주세요. 원본은 보관됩니다.');
          }
          const data: Record<string, unknown> = { ...item, userId };
          // Explicit nulls clear optional fields in merge writes.
          const optionalFields = {
            folders: ['description', 'archivedAt'],
            sets: ['description'],
            cards: ['frontImageUrl', 'backImageUrl', 'imageUrl'],
          };
          for (const key of optionalFields[kind]) {
            data[key] ??= null;
          }
          for (const key of Object.keys(data)) if (data[key] === undefined) data[key] = null;
          if (kind === 'cards' && progressChangedIds.has(item.id)) {
            if ((item as Card).memory) {
              data.memory = (item as Card).memory;
              delete data.familiarity;
              delete data.familiarityAt;
              delete data.learned;
            } else {
              // Never store a null score: an unrated card has no score fields, and learned is retired.
              data.familiarity = (item as Card).familiarity ?? deleteField();
              data.familiarityAt = (item as Card).familiarityAt ?? deleteField();
              data.learned = deleteField();
              // Reset (no progress at all) also clears the server's memory; a legacy-only card
              // never touches it.
              if ((item as Card).familiarity === undefined && (item as Card).familiarityAt === undefined) {
                data.memory = deleteField();
              } else delete data.memory;
            }
          } else if (kind === 'cards') {
            // This device did not change the progress: leave the server's memory, score (and a
            // legacy learned flag it may still read as 75) untouched.
            delete data.memory;
            delete data.familiarity;
            delete data.familiarityAt;
            delete data.learned;
          }
          const card = kind === 'cards' ? {
            id: item.id, base: (item as Card).contentVersion ?? null, version: crypto.randomUUID(),
          } : undefined;
          if (card) {
            data.baseContentVersion = card.base;
            data.contentVersion = card.version;
          }
          validateDocument(data);
          operations.push({ key: `${kind}:${item.id}`, card,
            apply: batch => batch.set(doc(db!, names[kind], item.id), data, { merge: true }) });
        }
      }
      for (let i = 0; i < operations.length; i += 400) {
        if (!active()) throw new Error('Authentication session changed');
        const batch = writeBatch(db);
        const chunk = operations.slice(i, i + 400);
        chunk.forEach(operation => operation.apply(batch));
        const keys = chunk.map(operation => operation.key);
        let reconciled = false;
        await commitWrite(async () => {
          for (const key of keys) notSent.delete(key);
          try {
            await batch.commit();
          } catch (error) {
            const code = (error as { code?: string }).code;
            if (code === 'permission-denied' || code === 'invalid-argument' || code === 'failed-precondition') {
              const results = await Promise.all(chunk.map(async ({ key, card }): Promise<SyncWriteResult> => {
                if (code === 'permission-denied' && card && active()) {
                  const owned = await getDocsFromServer(query(collection(db!, names.cards),
                    where('userId', '==', userId), where(documentId(), '==', card.id)));
                  const remote = owned.docs[0];
                  if (remote) {
                    const serverCard = readCard(remote.id, remote.data(), userId);
                    if ((serverCard.contentVersion ?? null) !== card.base) {
                      return { key, outcome: 'conflict', serverCard };
                    }
                  } else if (card.base !== null) return { key, outcome: 'missing' };
                }
                return { key, outcome: 'not-sent' };
              }));
              await record?.(results);
              // The rejected batch was atomic. Let the sync loop reload the outbox
              // before sending any unaffected operations.
              reconciled = Boolean(record && results.some(result => result.outcome !== 'not-sent'));
              if (reconciled) return;
            }
            throw error;
          }
          await record?.(chunk.map(({ key, card }) => ({ key, outcome: 'written', contentVersion: card?.version })));
        }, active);
        if (reconciled) {
          if (notSent.size) await record?.(Array.from(notSent, key => ({ key, outcome: 'not-sent' })));
          return missingDeletes;
        }
      }
    } catch (error) {
      if (notSent.size) await record?.(Array.from(notSent, key => ({ key, outcome: 'not-sent' })));
      throw error;
    }
    for (let i = 0; i < individualWrites.length; i += 25) {
      const chunk = individualWrites.slice(i, i + 25);
      await commitWrite(async () => {
        const results = await Promise.allSettled(chunk.map(async write => {
          const result = await write();
          await record?.([result]);
        }));
        const failure = results.find(result => result.status === 'rejected');
        if (failure) throw failure.reason;
      }, active);
    }
    return missingDeletes;
  },

  /**
   * Firebase Firestore로부터 현재 사용자의 모든 폴더, 세트, 카드 데이터를 조회합니다.
   */
  async fetchAllData(userId: string): Promise<AccountData> {
    if (!db || !isFirebaseConfigured || !userId) throw new Error('Firebase is unavailable');

    try {
      const [foldersSnap, setsSnap, cardsSnap] = await bounded(Promise.all([
        getDocsFromServer(query(collection(db, 'flashcard_folders'), where('userId', '==', userId))),
        getDocsFromServer(query(collection(db, 'flashcard_sets'), where('userId', '==', userId))),
        getDocsFromServer(query(collection(db, 'flashcard_cards'), where('userId', '==', userId))),
      ]));

      const folders: Folder[] = foldersSnap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: data.id || d.id,
            userId: data.userId || userId,
            title: data.title || '',
            description: data.description || undefined,
            createdAt: Number(data.createdAt || 0),
            archivedAt: typeof data.archivedAt === 'number' ? data.archivedAt : undefined,
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt);

      const sets: CardSet[] = setsSnap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: data.id || d.id,
            userId: data.userId || userId,
            folderId: data.folderId || null,
            title: data.title || '',
            description: data.description || undefined,
            createdAt: Number(data.createdAt || 0),
            updatedAt: Number(data.updatedAt || 0),
          };
        })
        .sort((a, b) => b.updatedAt - a.updatedAt);

      const rawCards = cardsSnap.docs.map(d => readCard(d.id, d.data(), userId));

      // 1. 현재 존재하는 유효 세트 ID 목록 확인
      const validSetIds = new Set(sets.map((s) => s.id));
      const validRawCards: Card[] = [];
      const orphanCardIds: string[] = [];

      rawCards.forEach((c) => {
        if (validSetIds.has(c.setId)) {
          validRawCards.push(c);
        } else {
          orphanCardIds.push(c.id);
        }
      });

      // 3. 유효 세트의 카드들만 세트별로 묶어서 정렬하고, order가 없는 카드는 index를 부여
      const cardsBySet = new Map<string, Card[]>();
      validRawCards.forEach((c) => {
        const list = cardsBySet.get(c.setId) || [];
        list.push(c);
        cardsBySet.set(c.setId, list);
      });

      const cards: Card[] = [];
      const cardsToMigrate: Card[] = [];

      cardsBySet.forEach((setCardsList) => {
        const sorted = sortCardsByOrder(setCardsList);
        sorted.forEach((card, index) => {
          if (card.order === undefined) {
            const updatedCard = { ...card, order: index };
            cards.push(updatedCard);
            cardsToMigrate.push(updatedCard);
          } else {
            cards.push(card);
          }
        });
      });

      return { folders, sets, cards };
    } catch (err) {
      console.error('Firebase Firestore 데이터 조회 실패:', err);
      throw err;
    }
  },

  /**
   * 단건 폴더 저장
   */
  async upsertFolder(folder: Folder, userId: string): Promise<void> {
    if (!db || !isFirebaseConfigured || !userId) return;
    const docRef = doc(db, 'flashcard_folders', folder.id);
    await setDoc(
      docRef,
      {
        id: folder.id,
        userId,
        title: folder.title,
        description: folder.description || null,
        createdAt: folder.createdAt,
        archivedAt: folder.archivedAt ?? null,
      },
      { merge: true }
    );
  },

  /**
   * 복수 폴더 일괄 저장
   */
  async batchUpsertFolders(folders: Folder[], userId: string): Promise<void> {
    if (!db || !isFirebaseConfigured || !userId || folders.length === 0) return;
    const ops = folders.map((f) => (batch: WriteBatch) => {
      const docRef = doc(db!, 'flashcard_folders', f.id);
      batch.set(
        docRef,
        {
          id: f.id,
          userId,
          title: f.title,
          description: f.description || null,
          createdAt: f.createdAt,
          archivedAt: f.archivedAt ?? null,
        },
        { merge: true }
      );
    });
    await commitInBatches(ops);
  },

  /**
   * 폴더 단건 삭제
   */
  async deleteFolder(folderId: string): Promise<void> {
    if (!db || !isFirebaseConfigured) return;
    await deleteDoc(doc(db, 'flashcard_folders', folderId));
  },

  /**
   * 복수 폴더 일괄 삭제
   */
  async batchDeleteFolders(folderIds: string[]): Promise<void> {
    if (!db || !isFirebaseConfigured || folderIds.length === 0) return;
    const ops = folderIds.map((id) => (batch: WriteBatch) => {
      batch.delete(doc(db!, 'flashcard_folders', id));
    });
    await commitInBatches(ops);
  },

  /**
   * 단건 세트 저장
   */
  async upsertSet(cardSet: CardSet, userId: string): Promise<void> {
    if (!db || !isFirebaseConfigured || !userId) return;
    const docRef = doc(db, 'flashcard_sets', cardSet.id);
    await setDoc(
      docRef,
      {
        id: cardSet.id,
        userId,
        folderId: cardSet.folderId || null,
        title: cardSet.title,
        description: cardSet.description || null,
        createdAt: cardSet.createdAt,
        updatedAt: cardSet.updatedAt,
      },
      { merge: true }
    );
  },

  /**
   * 복수 세트 일괄 저장
   */
  async batchUpsertSets(sets: CardSet[], userId: string): Promise<void> {
    if (!db || !isFirebaseConfigured || !userId || sets.length === 0) return;
    const ops = sets.map((s) => (batch: WriteBatch) => {
      const docRef = doc(db!, 'flashcard_sets', s.id);
      batch.set(
        docRef,
        {
          id: s.id,
          userId,
          folderId: s.folderId || null,
          title: s.title,
          description: s.description || null,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
        },
        { merge: true }
      );
    });
    await commitInBatches(ops);
  },

  /**
   * 세트 단건 삭제
   */
  async deleteSet(setId: string): Promise<void> {
    if (!db || !isFirebaseConfigured) return;
    await deleteDoc(doc(db, 'flashcard_sets', setId));
  },

  /**
   * 복수 세트 일괄 삭제
   */
  async batchDeleteSets(setIds: string[]): Promise<void> {
    if (!db || !isFirebaseConfigured || setIds.length === 0) return;
    const ops = setIds.map((id) => (batch: WriteBatch) => {
      batch.delete(doc(db!, 'flashcard_sets', id));
    });
    await commitInBatches(ops);
  },

  /**
   * 카드 단건 삭제
   */
  async deleteCard(cardId: string): Promise<void> {
    if (!db || !isFirebaseConfigured) return;
    await deleteDoc(doc(db, 'flashcard_cards', cardId));
  },

  /**
   * 복수 카드 일괄 삭제
   */
  async batchDeleteCards(cardIds: string[]): Promise<void> {
    if (!db || !isFirebaseConfigured || cardIds.length === 0) return;
    const ops = cardIds.map((id) => (batch: WriteBatch) => {
      batch.delete(doc(db!, 'flashcard_cards', id));
    });
    await commitInBatches(ops);
  },
};
