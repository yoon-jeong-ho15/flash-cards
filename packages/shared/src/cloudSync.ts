import {
  PROGRESS_FIELDS, addDays, isDailyAmount, isTodayPicks, mergeStudyDays, mergeTodayPicks, progressFromStored, progressWriteFields,
  sameStudyDays, sameTodayPicks, studyDaysFromStored,
  type Card, type CardSet, type Folder, type RecordSyncWrites, type StudyDays, type SyncWriteResult, type TodayPicks,
} from '@flashcards/types';
import { bounded } from './bounded';
import { cardDataImages, validateDocument } from './imageSync';

export interface CloudData { folders: Folder[]; sets: CardSet[]; cards: Card[] }
export type CloudKind = keyof CloudData;

/** One queued change. `set` writes the whole document; `progress` only a card's study progress. */
export type CloudWrite =
  | { type: 'delete'; kind: CloudKind; id: string }
  | { type: 'progress'; card: Card }
  | { type: 'set'; kind: 'folders'; item: Folder }
  | { type: 'set'; kind: 'sets'; item: CardSet }
  /** `progressChanged`: this device changed the progress, so the write carries it. */
  | { type: 'set'; kind: 'cards'; item: Card; progressChanged: boolean };
type SetWrite = Extract<CloudWrite, { type: 'set' }>;

interface DocSnapshot { id: string; data(): Record<string, any> }
/**
 * The Firestore functions used here. Each app passes its own, because the apps resolve different
 * builds of the SDK. Loosely typed: the SDK's types belong to one copy of the package.
 */
export interface FirestoreSdk {
  collection(db: any, name: string): any;
  doc(db: any, name: string, id: string): any;
  documentId(): any;
  where(field: any, operator: any, value: any): any;
  query(source: any, ...conditions: any[]): any;
  getDocsFromServer(query: any): Promise<{ docs: DocSnapshot[]; empty: boolean }>;
  updateDoc(ref: any, data: any): Promise<void>;
  deleteDoc(ref: any): Promise<void>;
  deleteField(): any;
  runTransaction<T>(db: any, update: (transaction: {
    get(ref: any): Promise<{ data(): Record<string, any> | undefined }>;
    set(ref: any, data: any): unknown;
  }) => Promise<T>): Promise<T>;
  writeBatch(db: any): { set(ref: any, data: any, options: { merge: boolean }): unknown; commit(): Promise<void> };
}

interface CloudSyncOptions {
  sdk: FirestoreSdk;
  db: () => unknown;
  currentUid: () => string | undefined;
  randomUUID: () => string;
}

interface CommitOptions {
  /** False once the account changed; nothing more is sent then. */
  active: () => boolean;
  /** Told the result of each write as it is known, so the queue survives a later failure. */
  record?: RecordSyncWrites;
  /** Uploads what a card needs right before its batch. Without it, every document is checked before the first batch. */
  prepareCard?: (card: Card) => Promise<Card>;
}

const names: Record<CloudKind, string> = {
  folders: 'flashcard_folders', sets: 'flashcard_sets', cards: 'flashcard_cards',
};
/** Optional fields sent as null when unset, because merge writes keep fields that are left out. */
const optionalFields: Record<CloudKind, string[]> = {
  folders: ['description', 'archivedAt'],
  sets: ['description'],
  cards: ['frontImageUrl', 'backImageUrl', 'imageUrl'],
};
const BATCH_LIMIT = 400;
const PARALLEL_WRITES = 25;
/** Today's list and the study log come on top of the cards, so a slow answer must not hold up their sync for long. */
const EXTRAS_TIMEOUT_MS = 8000;
const rejections = ['permission-denied', 'invalid-argument', 'failed-precondition'];
const codeOf = (error: unknown) => (error as { code?: string }).code;

function* chunks<T>(items: T[], size: number): Generator<T[]> {
  for (let i = 0; i < items.length; i += size) yield items.slice(i, i + size);
}

function readCard(stored: DocSnapshot, userId: string): Card {
  const { id } = stored;
  const v = stored.data();
  const backImage = v.backImageUrl || v.imageUrl || undefined;
  return {
    id, userId, setId: v.setId || v.deckId || '',
    order: v.order == null ? undefined : Number(v.order),
    termRichText: v.termRichText || '', definitionRichText: v.definitionRichText || '',
    frontImageUrl: v.frontImageUrl || undefined, backImageUrl: backImage, imageUrl: backImage,
    ...progressFromStored(v),
    ...(typeof v.contentVersion === 'string' && { contentVersion: v.contentVersion }),
  };
}

/** One document per account, named after it. The list is kept as text: Firestore would index every card id in it. */
function readToday(stored: Record<string, any> | undefined): TodayPicks | undefined {
  try {
    const picks: unknown = JSON.parse(stored?.picks);
    return isTodayPicks(picks) ? picks : undefined;
  } catch {
    return undefined;
  }
}

/** One document per account, kept as text for the same reason: Firestore would index every day and device. */
function readStudyDays(stored: Record<string, any> | undefined): StudyDays {
  try {
    return studyDaysFromStored(JSON.parse(stored?.days));
  } catch {
    return {};
  }
}

function readFolder(stored: DocSnapshot, userId: string): Folder {
  const { id } = stored;
  const v = stored.data();
  return {
    id, userId, title: v.title || '', description: v.description || '',
    color: v.color || undefined, icon: v.icon || undefined, createdAt: Number(v.createdAt || 0),
    archivedAt: typeof v.archivedAt === 'number' ? v.archivedAt : undefined,
    // Left out when unset: a key with undefined would be written as null and clear another device's setting.
    ...(isDailyAmount(v.dailyNew) && { dailyNew: v.dailyNew }),
    ...(isDailyAmount(v.dailyReview) && { dailyReview: v.dailyReview }),
  };
}

function readSet(stored: DocSnapshot, userId: string): CardSet {
  const { id } = stored;
  const v = stored.data();
  return {
    id, userId, folderId: v.folderId || null, title: v.title || '', description: v.description || '',
    createdAt: Number(v.createdAt || 0), updatedAt: Number(v.updatedAt || 0),
  };
}

/** Reads and writes one account's documents, the same way on web and mobile. */
export function createCloudSync({ sdk, db, currentUid, randomUUID }: CloudSyncOptions) {
  // A timed-out write may still settle. Wait for it before submitting a retry or a newer edit.
  let outstandingWrite: Promise<void> = Promise.resolve();
  const check = (active: () => boolean) => { if (!active()) throw new Error('계정이 변경되었습니다.'); };
  const commitWrite = async (write: () => Promise<void>, active: () => boolean) => {
    await bounded(outstandingWrite);
    check(active);
    const work = write();
    outstandingWrite = work.catch(() => {});
    await bounded(work);
  };
  const target = (kind: CloudKind, id: string) => sdk.doc(db(), names[kind], id);
  const findOwned = async (kind: CloudKind, id: string, uid: string): Promise<DocSnapshot | undefined> =>
    (await sdk.getDocsFromServer(sdk.query(sdk.collection(db(), names[kind]),
      sdk.where('userId', '==', uid), sdk.where(sdk.documentId(), '==', id)))).docs[0];

  /** Returns false when the document does not exist. */
  const writeExisting = async (kind: CloudKind, id: string, uid: string, active: () => boolean, write: () => Promise<void>) => {
    try {
      await write();
      return true;
    } catch (error) {
      check(active);
      if (codeOf(error) === 'not-found') return false;
      if (codeOf(error) !== 'permission-denied') throw error;
      // Missing documents can also be denied by the ownership rule. Confirm on the server.
      const owned = await findOwned(kind, id, uid);
      check(active);
      if (owned) throw error;
      return false;
    }
  };

  const encode = async (write: SetWrite, uid: string, prepareCard: CommitOptions['prepareCard']) => {
    const { kind, item } = write;
    const key = `${kind}:${item.id}`;
    let content = item;
    if (write.kind === 'cards') {
      const card = prepareCard ? await prepareCard(write.item) : write.item;
      if (cardDataImages(card).length) {
        throw new Error('이미지 업로드가 완료되지 않았습니다. 연결을 확인한 후 다시 동기화해 주세요. 원본은 보관됩니다.');
      }
      content = card;
    }
    const data: Record<string, unknown> = { ...content, userId: uid };
    for (const field of [...optionalFields[kind], ...Object.keys(data)]) data[field] ??= null;
    if (write.kind !== 'cards') {
      validateDocument(data);
      return { key, kind, id: item.id, data };
    }
    // Progress this device did not change is left out, so the server keeps its own.
    for (const field of PROGRESS_FIELDS) delete data[field];
    if (write.progressChanged) Object.assign(data, progressWriteFields(write.item, sdk.deleteField));
    const base = write.item.contentVersion ?? null;
    const version = randomUUID();
    data.baseContentVersion = base;
    data.contentVersion = version;
    validateDocument(data);
    return { key, kind, id: item.id, data, card: { base, version } };
  };
  type Encoded = Awaited<ReturnType<typeof encode>>;

  /** Why the server refused one document of a rejected batch. */
  const explainRejection = async ({ key, id, card }: Encoded, code: string, uid: string, active: () => boolean): Promise<SyncWriteResult> => {
    if (code === 'permission-denied' && card && active()) {
      const remote = await findOwned('cards', id, uid);
      if (remote) {
        const serverCard = readCard(remote, uid);
        if ((serverCard.contentVersion ?? null) !== card.base) return { key, outcome: 'conflict', serverCard };
      } else if (card.base !== null) return { key, outcome: 'missing' };
    }
    return { key, outcome: 'not-sent' };
  };

  return {
    /** Settles once earlier writes have, so late results are recorded before the queue is read. */
    waitForWrites: () => bounded(outstandingWrite),

    /** Sends the queued changes. Returns the `kind:id` keys of deletes whose document did not exist. */
    async commit(uid: string, writes: CloudWrite[], { active: isActive, record, prepareCard }: CommitOptions): Promise<string[]> {
      const active = () => isActive() && currentUid() === uid;
      const sets = writes.filter((write): write is SetWrite => write.type === 'set');
      const notSent = new Set(sets.map(({ kind, item }) => `${kind}:${item.id}`));
      const missingDeletes: string[] = [];
      const encodeAll = async (items: SetWrite[]) => {
        const documents: Encoded[] = [];
        for (const item of items) {
          check(active);
          documents.push(await encode(item, uid, prepareCard));
        }
        return documents;
      };
      try {
        const encoded = prepareCard ? undefined : new Map((await encodeAll(sets)).map((item, i) => [sets[i], item]));
        for (const chunk of chunks(sets, BATCH_LIMIT)) {
          const documents = encoded ? chunk.map((write) => encoded.get(write)!) : await encodeAll(chunk);
          const batch = sdk.writeBatch(db());
          for (const { kind, id, data } of documents) batch.set(target(kind, id), data, { merge: true });
          let reconciled = false;
          await commitWrite(async () => {
            for (const { key } of documents) notSent.delete(key);
            try {
              await batch.commit();
            } catch (error) {
              const code = codeOf(error);
              if (code && rejections.includes(code)) {
                const results = await Promise.all(documents.map((item) => explainRejection(item, code, uid, active)));
                await record?.(results);
                // The rejected batch was atomic. Let the caller reload its queue before sending the rest.
                reconciled = Boolean(record && results.some((result) => result.outcome !== 'not-sent'));
                if (reconciled) return;
              }
              throw error;
            }
            await record?.(documents.map(({ key, card }) => ({ key, outcome: 'written', contentVersion: card?.version })));
          }, active);
          if (reconciled) {
            if (notSent.size) await record?.(Array.from(notSent, (key) => ({ key, outcome: 'not-sent' })));
            return missingDeletes;
          }
        }
      } catch (error) {
        if (notSent.size) await record?.(Array.from(notSent, (key) => ({ key, outcome: 'not-sent' })));
        throw error;
      }

      // Written one by one: a missing document must not reject a batch of unrelated changes.
      const sendAlone = async (write: Exclude<CloudWrite, SetWrite>): Promise<SyncWriteResult> => {
        if (write.type === 'progress') {
          const { id } = write.card;
          const payload = progressWriteFields(write.card, sdk.deleteField);
          const exists = await writeExisting('cards', id, uid, active, () => sdk.updateDoc(target('cards', id), payload));
          return { key: `cards:${id}`, outcome: exists ? 'written' : 'missing' };
        }
        const { kind, id } = write;
        const key = `${kind}:${id}`;
        const deleted = await writeExisting(kind, id, uid, active, () => sdk.deleteDoc(target(kind, id)));
        if (!deleted) missingDeletes.push(key);
        return { key, outcome: deleted ? 'written' : 'missing' };
      };
      const alone = writes.filter((write): write is Exclude<CloudWrite, SetWrite> => write.type !== 'set');
      for (const chunk of chunks(alone, PARALLEL_WRITES)) {
        await commitWrite(async () => {
          const results = await Promise.allSettled(chunk.map(async (write) => {
            const result = await sendAlone(write);
            await record?.([result]);
          }));
          const failure = results.find((result) => result.status === 'rejected');
          if (failure) throw failure.reason;
        }, active);
      }
      return missingDeletes;
    },

    /**
     * Merges this device's list of `day` with the account's, stores the outcome and returns it. Lists of other days
     * are left out; undefined when neither side has one for `day`.
     */
    syncToday(uid: string, day: string, local: TodayPicks | undefined): Promise<TodayPicks | undefined> {
      const ref = sdk.doc(db(), 'flashcard_today', uid);
      const own = local?.day === day ? local : undefined;
      return bounded(sdk.runTransaction(db(), async (transaction) => {
        check(() => currentUid() === uid);
        const stored = readToday((await transaction.get(ref)).data());
        const remote = stored?.day === day ? stored : undefined;
        if (!own) return remote;
        const merged = mergeTodayPicks(remote, own);
        // Another time zone may be a day ahead: its list stays, and this device keeps its own.
        if (stored?.day !== addDays(day, 1) && !sameTodayPicks(remote, merged))
          transaction.set(ref, { day, picks: JSON.stringify(merged) });
        return merged;
      }), EXTRAS_TIMEOUT_MS);
    },

    /** Merges this device's study log with the account's, stores the outcome and returns it. Sending it again changes nothing. */
    syncStudyLog(uid: string, local: StudyDays): Promise<StudyDays> {
      const ref = sdk.doc(db(), 'flashcard_study_log', uid);
      return bounded(sdk.runTransaction(db(), async (transaction) => {
        check(() => currentUid() === uid);
        const remote = readStudyDays((await transaction.get(ref)).data());
        const merged = mergeStudyDays(remote, local);
        if (!sameStudyDays(remote, merged)) transaction.set(ref, { days: JSON.stringify(merged) });
        return merged;
      }), EXTRAS_TIMEOUT_MS);
    },

    /** Everything the account has, without cards whose set is gone. */
    async fetchAll(uid: string): Promise<CloudData> {
      const read = async (kind: CloudKind) =>
        (await sdk.getDocsFromServer(sdk.query(sdk.collection(db(), names[kind]), sdk.where('userId', '==', uid)))).docs;
      const [folders, sets, cards] = await bounded(Promise.all([read('folders'), read('sets'), read('cards')]));
      const setIds = new Set(sets.map((item) => item.id));
      return {
        folders: folders.map((item) => readFolder(item, uid)),
        sets: sets.map((item) => readSet(item, uid)),
        cards: cards.map((item) => readCard(item, uid)).filter((card) => setIds.has(card.setId)),
      };
    },
  };
}
