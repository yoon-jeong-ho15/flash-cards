import { digest, CryptoDigestAlgorithm, randomUUID } from 'expo-crypto';
import { bounded, cardDataImages, createCloudSync, replaceCardImage, type CloudWrite } from '@flashcards/shared';
import { collection, deleteDoc, deleteField, doc, documentId, getDocsFromServer, query, runTransaction, updateDoc, where, writeBatch } from 'firebase/firestore';
import { auth, configured, db, storage } from './firebase';
import { getDownloadURL, ref, uploadBytesResumable, type UploadTaskSnapshot } from 'firebase/storage';
import type { Card, ImageUpload, Operation, Snapshot, Transport } from '../core/types';

const sync = createCloudSync({
  sdk: { collection, deleteDoc, deleteField, doc, documentId, getDocsFromServer, query, runTransaction, updateDoc, where, writeBatch },
  db: () => db,
  currentUid: () => auth?.currentUser?.uid,
  randomUUID,
});

export async function uploadImage(dataUrl: string, uid: string, active: () => boolean): Promise<string> {
  if (!storage || !active() || auth?.currentUser?.uid !== uid) throw new Error('로그인 상태를 확인해 주세요.');
  const format = dataUrl.match(/^data:(image\/(png|jpe?g|gif|webp));base64,([a-z0-9+/=\s]+)$/i);
  if (!format) throw new Error('지원하지 않는 이미지 형식입니다.');
  const [, contentType, extension, encoded] = format;
  const bytes = Uint8Array.from(atob(encoded.replace(/\s/g, '')), char => char.charCodeAt(0));
  if (!bytes.length || bytes.length > 5 * 1024 * 1024) throw new Error('5MB 이하의 이미지를 선택해 주세요.');
  const hash = Array.from(new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, bytes)), n => n.toString(16).padStart(2, '0')).join('');
  const check = () => { if (!active() || auth?.currentUser?.uid !== uid) throw new Error('계정이 변경되었습니다.'); };
  check();
  const path = `cards/${uid}/sha256_${hash}.${extension.toLowerCase().replace('jpeg', 'jpg')}`;
  try {
    const url = await bounded(getDownloadURL(ref(storage, path)), 8000);
    check();
    return url;
  } catch (error) { if ((error as { code?: string }).code !== 'storage/object-not-found') throw error; }
  check();
  const task = uploadBytesResumable(ref(storage, path), bytes, { contentType: contentType.toLowerCase(), cacheControl: 'public,max-age=31536000' });
  try {
    const completed = new Promise<UploadTaskSnapshot>((resolve, reject) => task.then(resolve, reject));
    const result = await bounded(completed, 15000);
    if (!active() || auth?.currentUser?.uid !== uid) throw new Error('계정이 변경되었습니다.');
    const url = await bounded(getDownloadURL(result.ref), 8000);
    check();
    return url;
  } catch (error) { task.cancel(); throw error; }
}
async function uploadEmbeddedImages(card: Card, uid: string, active: () => boolean, cache: Map<string, string>, onImage?: (image: ImageUpload) => Promise<void>): Promise<Card> {
  let output = card;
  for (const original of cardDataImages(card)) {
    if (!cache.has(original)) cache.set(original, await uploadImage(original, uid, active));
    const url = cache.get(original)!;
    // Persist each upload before a batch commit; partial failures retain reusable results.
    await onImage?.({ cardId: card.id, original, url });
    output = replaceCardImage(output, original, url);
  }
  return output;
}
/** The change an outbox entry stands for, read from the latest snapshot. */
function queuedWrite(snapshot: Snapshot, { kind, id, deleted, learnedOnly, progressChanged }: Operation): CloudWrite {
  if (deleted) return { type: 'delete', kind, id };
  const find = <T extends { id: string }>(items: T[]): T => {
    const item = items.find(item => item.id === id);
    if (!item) throw new Error('동기화할 자료를 찾을 수 없습니다.');
    return item;
  };
  if (kind === 'folders') return { type: 'set', kind, item: find(snapshot.folders) };
  if (kind === 'sets') return { type: 'set', kind, item: find(snapshot.sets) };
  const card = find(snapshot.cards);
  return learnedOnly ? { type: 'progress', card } : { type: 'set', kind, item: card, progressChanged: Boolean(progressChanged) };
}
export const cloud: Transport = {
  available: configured,
  waitForWrites: sync.waitForWrites,
  syncToday: sync.syncToday,
  syncStudyLog: sync.syncStudyLog,
  async push(uid, snapshot, active, onImage, record) {
    if (!db) throw new Error('Firebase 설정을 확인해 주세요.');
    const cache = new Map<string, string>(Object.entries(snapshot.imageCache || {}).map(([url, data]) => [data, url]));
    return sync.commit(uid, Object.values(snapshot.outbox).map(operation => queuedWrite(snapshot, operation)), {
      active, record, prepareCard: card => uploadEmbeddedImages(card, uid, active, cache, onImage),
    });
  },
  async pull(uid) {
    if (!db || auth?.currentUser?.uid !== uid) throw new Error('로그인 상태를 확인해 주세요.');
    return sync.fetchAll(uid);
  },
};
