import {
  PROGRESS_FIELDS, progressFromStored, progressWriteFields, type RecordSyncWrites, type SyncWriteResult,
} from '@flashcards/types';
import { sortCards } from '@flashcards/shared';
import {
  collection,
  deleteField,
  type DocumentData,
  doc,
  documentId,
  getDocsFromServer,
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
    ...progressFromStored(data),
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
            const payload = progressWriteFields(item as Card, deleteField);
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
          if (kind === 'cards') {
            // Progress this device did not change is left out, so the server keeps its own.
            for (const key of PROGRESS_FIELDS) delete data[key];
            if (progressChangedIds.has(item.id)) Object.assign(data, progressWriteFields(item as Card, deleteField));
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

      // Cards of deleted sets are left out; a card saved without an order gets its position in the set.
      const cardsBySet = new Map<string, Card[]>(sets.map((s) => [s.id, []]));
      for (const d of cardsSnap.docs) {
        const card = readCard(d.id, d.data(), userId);
        cardsBySet.get(card.setId)?.push(card);
      }
      const cards = [...cardsBySet.values()].flatMap((list) =>
        sortCards(list).map((card, index) => (card.order === undefined ? { ...card, order: index } : card))
      );

      return { folders, sets, cards };
    } catch (err) {
      console.error('Firebase Firestore 데이터 조회 실패:', err);
      throw err;
    }
  },
};
