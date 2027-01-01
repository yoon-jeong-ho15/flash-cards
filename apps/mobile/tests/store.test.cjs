const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const { fileURLToPath } = require('node:url');
const { harness, item, deferred, tick, user, accountKey, emptySnapshot } = require('./helpers.cjs');

const correctChoice = { kind: 'choice', correct: true };

test('failed device persistence publishes no data or outbox, and a retry succeeds', async () => {
  const { store, storage, durable } = harness(); await store.switchUser(null);
  const before = store.getState(), stored = durable();
  const original = storage.save; storage.save = async () => { throw Error('disk full'); };
  await assert.rejects(store.saveSet(undefined, { title: '세트' }, [item()]), /disk full/);
  assert.equal(store.getState().sets, before.sets); assert.equal(store.getState().outbox, before.outbox);
  assert.deepEqual(durable(), stored);
  storage.save = original; await store.saveSet(undefined, { title: '세트' }, [item()]);
  const saved = durable();
  assert.equal(saved.sets.length, 1); assert.equal(saved.cards.length, 1); assert.equal(Object.keys(saved.outbox).length, 2);
  assert.equal('user' in saved, false); assert.equal('session' in saved, false); assert.equal('online' in saved, false);
});
test('guest and each signed-in account retain independent durable data, preferences, and outboxes', async () => {
  const { store, map } = harness(); await store.switchUser(null);
  await store.saveSet(undefined, { title: 'guest' }, [item()]);
  await store.switchUser(user('a')); await store.saveSet(undefined, { title: 'A' }, [item()]);
  await store.setPreferences({ lastStudiedSetId: 'A', setSort: 'name-asc' });
  await store.switchUser(user('b')); assert.equal(store.getState().sets.length, 0);
  await store.saveSet(undefined, { title: 'B' }, [item()]);
  await store.switchUser(null); assert.equal(store.getState().sets[0].title, 'guest');
  const restarted = harness({}, map).store; await restarted.switchUser(user('a'));
  assert.equal(restarted.getState().sets[0].title, 'A');
  assert.equal(restarted.getState().preferences.setSort, 'name-asc'); assert.equal(Object.keys(restarted.getState().outbox).length, 2);
});
test('archiving a folder keeps its sets and cards and queues the folder; restoring clears the mark', async () => {
  const { store } = harness(); await store.switchUser(user('a'));
  const folderId = await store.saveFolder(undefined, '폴더', '');
  await store.saveSet(undefined, { title: '세트', folderId }, [item()]);
  store.setOnline(false);
  await store.setFolderArchived(folderId, true);
  assert.equal(typeof store.getState().folders[0].archivedAt, 'number');
  assert.equal(store.getState().sets[0].folderId, folderId); assert.equal(store.getState().cards.length, 1);
  assert.ok(store.getState().outbox[`folders:${folderId}`]);
  await store.setFolderArchived(folderId, false);
  assert.equal('archivedAt' in store.getState().folders[0], false);
});
test('folder deletion retains set/card IDs and memory, then set deletion enqueues tombstones', async () => {
  const { store, cloud } = harness(); await store.switchUser(user('a'));
  const folderId = await store.saveFolder(undefined, '폴더', '');
  const setId = await store.saveSet(undefined, { title: '세트', folderId }, [item()]);
  const cardId = store.getState().cards[0].id; await store.recordReview(cardId, correctChoice);
  cloud.pull = async () => ({ folders: store.getState().folders, sets: store.getState().sets, cards: store.getState().cards });
  cloud.available = true;
  await store.sync(false);
  store.setOnline(false);
  await store.deleteFolder(folderId);
  assert.equal(store.getState().sets[0].folderId, null); assert.equal(store.getState().cards[0].memory.reps, 1);
  assert.equal(store.getState().cards[0].id, cardId);
  await store.deleteSet(setId); assert.equal(store.getState().cards.length, 0);
  assert.equal(store.getState().outbox[`cards:${cardId}`].deleted, true);
  assert.equal(store.getState().outbox[`sets:${setId}`].deleted, true);
});
test('saving card order preserves current memory and legacy images, while removing empty cards', async () => {
  const { store } = harness(); await store.switchUser(null);
  const id = await store.saveSet(undefined, { title: '세트' }, [item('A'), item('B')]);
  const [a,b] = store.getState().cards; await store.recordReview(a.id, correctChoice);
  const rated = store.getState().cards.find(card => card.id === a.id);
  await store.saveSet(id, { title: '수정' }, [b, { ...a, memory: { stability: 1, difficulty: 5, due: 1, lastReview: 1, reps: 9, lapses: 0 } }, { termRichText: '<p>&nbsp;\u200b</p>', definitionRichText: '' }, { termRichText: '', definitionRichText: '', imageUrl: 'https://example.com/photo.jpg' }]);
  const cards = store.getState().cards;
  assert.deepEqual(cards.map(c => c.order), [0,1,2]); assert.equal(cards[0].id, b.id);
  assert.deepEqual(cards[1].memory, rated.memory); assert.equal(cards[0].memory, undefined);
  assert.equal(cards[2].backImageUrl, 'https://example.com/photo.jpg');
  await assert.rejects(store.saveSet(id, { title: '세트', folderId: 'missing' }, [item()]), /폴더가 삭제/);
});
test('async concurrent mutations are serialized instead of overwriting one another', async () => {
  const { store } = harness(); await store.switchUser(null);
  await Promise.all(Array.from({ length: 20 }, (_, i) => store.saveFolder(undefined, `폴더 ${i}`, '')));
  assert.equal(store.getState().folders.length, 20); assert.equal(Object.keys(store.getState().outbox).length, 20);
});
test('an acknowledgement cannot clear a newer edit made while a push is in flight', async () => {
  const started = deferred(), release = deferred(); const sent = [];
  const { store, cloud } = harness({ push: async (_, snapshot) => { sent.push(snapshot); if (sent.length === 1) { started.resolve(); await release.promise; } } });
  await store.switchUser(user('a')); const id = await store.saveSet(undefined, { title: '세트' }, [item()]);
  cloud.pull = async () => ({ folders: store.getState().folders, sets: store.getState().sets, cards: store.getState().cards });
  cloud.available = true; const work = store.sync(false); await started.promise;
  const card = store.getState().cards[0]; await store.recordReview(card.id, correctChoice);
  release.resolve(); await work;
  assert.equal(sent.length, 2); assert.equal(sent[0].cards[0].memory, undefined); assert.equal(sent[1].cards[0].memory.reps, 1);
  assert.equal(Object.keys(store.getState().outbox).length, 0); assert.equal(store.getState().sets[0].id, id);
});
test('a cloud read racing a local deletion is discarded and re-read after the delete is pushed', async () => {
  const began = deferred(), release = deferred(); let reads = 0; let server;
  const { store, cloud } = harness({
    push: async (_, value) => { server = { folders: value.folders, sets: value.sets, cards: value.cards }; },
    pull: async () => { reads++; const captured = server; if (reads === 1) { began.resolve(); await release.promise; } return captured; },
  });
  await store.switchUser(user('a')); const id = await store.saveSet(undefined, { title: '세트' }, [item()]);
  cloud.available = true; const work = store.sync(); await began.promise; await store.deleteSet(id); release.resolve(); await work;
  assert.equal(reads, 2); assert.equal(store.getState().sets.length, 0); assert.equal(store.getState().cards.length, 0);
});
test('a delayed old-account response cannot replace the new account cache', async () => {
  const began = deferred(), release = deferred();
  const map = new Map([[accountKey('b'), JSON.stringify({ ...emptySnapshot(), sets: [{ id: 'b-set', title: 'B', createdAt: 0, updatedAt: 0 }] })]]);
  const { store, cloud, durable } = harness({ pull: async uid => {
    if (uid === 'a') { began.resolve(); await release.promise; return { folders: [], sets: [{ id: 'a-set', title: 'A', createdAt: 0, updatedAt: 0 }], cards: [] }; }
    cloud.available = false; return { folders: [], sets: store.getState().sets, cards: [] };
  } }, map);
  await store.switchUser(user('a')); cloud.available = true; const work = store.sync(); await began.promise;
  await store.switchUser(user('b')); release.resolve(); await work; await tick(); await store.sync(false);
  assert.equal(store.getState().user.uid, 'b'); assert.equal(store.getState().sets[0].id, 'b-set');
  assert.equal(durable('b').sets[0].id, 'b-set');
});
test('network failure keeps the durable queue and a reconnect retries successfully', async () => {
  const { store, cloud, durable } = harness({ push: async () => { throw Error('network'); } });
  await store.switchUser(user('a')); await store.saveSet(undefined, { title: '세트' }, [item()]);
  cloud.available = true; await store.sync(false); assert.equal(store.getState().status, 'error');
  assert.equal(Object.keys(durable('a').outbox).length, 2);
  cloud.push = async () => {}; cloud.pull = async () => ({ folders: [], sets: store.getState().sets, cards: store.getState().cards });
  store.setOnline(false); store.setOnline(true); await store.sync();
  assert.equal(store.getState().status, 'synced'); assert.equal(Object.keys(store.getState().outbox).length, 0);
});
test('draft keys isolate accounts and different new-set target folders; remove follows in-flight write', async () => {
  const { store } = harness(); await store.switchUser(null);
  const guestKey = store.draftKey(undefined, 'folder1');
  assert.notEqual(guestKey, store.draftKey(undefined, 'folder2'));
  const draft = { title: 'draft', description: '', folderId: null, cards: [item()], savedAt: 1 };
  await Promise.all([store.writeDraft(guestKey, draft), store.removeDraft(guestKey)]); assert.equal(await store.readDraft(guestKey), null);
  await store.writeDraft(guestKey, draft); await store.switchUser(user('a'));
  assert.notEqual(store.draftKey(undefined, 'folder1'), guestKey); assert.equal(await store.readDraft(store.draftKey()), null);
  assert.deepEqual(await store.readDraft(guestKey), draft);
});
test('a corrupted account snapshot fails closed without replacing recovery data', async () => {
  const map = new Map([[accountKey(), '{invalid json']]); const { store, durable } = harness({}, map);
  await assert.rejects(store.switchUser(null)); assert.equal(store.getState().ready, false); assert.equal(map.get(accountKey()), '{invalid json');
  assert.equal(durable(), null);
});
test('loading a cache cannot restore stale session, user, or connectivity metadata', async () => {
  const map = new Map([[accountKey('a'), JSON.stringify({ ...emptySnapshot(), session: 999, online: true, user: user('wrong') })]]);
  const { store } = harness({}, map); store.setOnline(false); await store.switchUser(user('a'));
  assert.equal(store.getState().session, 1); assert.equal(store.getState().user.uid, 'a'); assert.equal(store.getState().online, false);
  await store.saveFolder(undefined, 'A', ''); await store.switchUser(null); await store.switchUser(user('a'));
  assert.equal(store.getState().session, 3);
});

const originalImage = 'data:image/jpeg;base64,YWJj';
const nameOf = (text, extension) => `${createHash('sha256').update(text).digest('hex')}.${extension}`;
/** How a stored card names a picture that is only on this device. */
const storedImage = `local-image:${nameOf('abc', 'jpg')}`;
const otherStoredImage = `local-image:${nameOf('def', 'png')}`;
const contents = uri => fs.readFile(fileURLToPath(uri), 'utf8');
const remoteImage = 'https://example.com/upload.jpg';
async function imageHarness(push) {
  const h = harness({ push });
  h.cloud.pull = async () => { const { folders, sets, cards } = h.store.getState(); return { folders, sets, cards }; };
  await h.store.switchUser(user('a'));
  await h.store.saveSet(undefined, { title: '세트' }, [{ ...item(), frontImageUrl: originalImage, backImageUrl: originalImage, imageUrl: originalImage, termRichText: `<p>before<img src="${originalImage}"></p>`, definitionRichText: `<img src="${originalImage}">` }]);
  return h;
}

test('image callbacks merge latest text/progress and retain newer pending revisions until the next push', async () => {
  const began = deferred(), release = deferred(), second = deferred(), finish = deferred(); const sent = [];
  const h = await imageHarness(async (_, snapshot, active, onImage) => {
    sent.push(snapshot);
    if (sent.length === 1) { began.resolve(); await release.promise; await onImage({ cardId: snapshot.cards[0].id, original: snapshot.cards[0].frontImageUrl, url: remoteImage }); }
    else { second.resolve(); await finish.promise; }
  });
  h.cloud.available = true; const work = h.store.sync(false); await began.promise;
  const id = h.store.getState().cards[0].id;
  await h.store.updateCard(id, { termRichText: `<p>edited<img src='${originalImage}'></p>` }); await h.store.recordReview(id, correctChoice);
  const revision = h.store.getState().outbox[`cards:${id}`].revision;
  release.resolve(); await second.promise;
  assert.equal(h.store.getState().outbox[`cards:${id}`].revision, revision);
  assert.equal(sent[1].cards[0].memory.reps, 1); assert.equal(sent[1].cards[0].termRichText, `<p>edited<img src='${remoteImage}'></p>`);
  finish.resolve(); await work; assert.equal(Object.keys(h.store.getState().outbox).length, 0);
});

test('replaced images survive an old upload in every attachment and HTML field', async () => {
  const began = deferred(), release = deferred(); let pushes = 0;
  const h = await imageHarness(async (_, snapshot, active, onImage) => {
    if (++pushes !== 1) return;
    began.resolve(); await release.promise; await onImage({ cardId: snapshot.cards[0].id, original: snapshot.cards[0].frontImageUrl, url: remoteImage });
  });
  h.cloud.available = true; const work = h.store.sync(false); await began.promise;
  const replacement = 'data:image/png;base64,ZGVm'; const id = h.store.getState().cards[0].id;
  await h.store.updateCard(id, { frontImageUrl: replacement, backImageUrl: replacement, imageUrl: replacement, termRichText: `<img src="${replacement}">`, definitionRichText: '<p>removed</p>' });
  release.resolve(); await work;
  const card = h.store.getState().cards[0];
  assert.equal(card.frontImageUrl, otherStoredImage); assert.equal(card.backImageUrl, otherStoredImage); assert.equal(card.imageUrl, otherStoredImage);
  assert.equal(card.termRichText, `<img src="${otherStoredImage}">`); assert.equal(card.definitionRichText, '<p>removed</p>');
});

test('upload callbacks cannot resurrect deleted cards or clear their tombstones', async () => {
  const began = deferred(), release = deferred(), nextPush = deferred(), finish = deferred(); let pushes = 0;
  const h = await imageHarness(async (_, snapshot, active, onImage) => {
    if (++pushes === 1) { began.resolve(); await release.promise; await onImage({ cardId: snapshot.cards[0].id, original: snapshot.cards[0].frontImageUrl, url: remoteImage }); }
    else { nextPush.resolve(); await finish.promise; }
  });
  h.cloud.available = true; const work = h.store.sync(false); await began.promise;
  const id = h.store.getState().cards[0].id; await h.store.deleteCard(id);
  release.resolve(); await nextPush.promise;
  assert.equal(h.store.getState().cards.length, 0); assert.equal(h.store.getState().outbox[`cards:${id}`].deleted, true);
  finish.resolve(); await work;
});

test('upload callback persistence failure retains original and queue; retry and restart retain URLs', async () => {
  const h = await imageHarness(async (_, snapshot, active, onImage) => onImage({ cardId: snapshot.cards[0].id, original: snapshot.cards[0].frontImageUrl, url: remoteImage }));
  const write = h.storage.save;
  h.storage.save = async (uid, before, after) => {
    if (after.imageNames[remoteImage]) throw Error('disk full');
    await write(uid, before, after);
  };
  h.cloud.available = true; await h.store.sync(false);
  assert.equal(h.store.getState().status, 'error'); assert.equal(h.store.getState().cards[0].frontImageUrl, storedImage);
  assert.equal(Object.keys(h.store.getState().outbox).length, 2);
  assert.equal(h.durable('a').cards[0].frontImageUrl, storedImage);
  h.storage.save = write; await h.store.sync(false);
  const restarted = harness({}, h.map).store; await restarted.switchUser(user('a'));
  assert.equal(restarted.getState().cards[0].frontImageUrl, remoteImage); assert.equal(await contents(restarted.resolveImage(remoteImage)), 'abc');
});

test('an old-account image callback cannot enter the next account snapshot', async () => {
  const began = deferred(), release = deferred();
  const h = await imageHarness(async (_, snapshot, active, onImage) => {
    began.resolve(); await release.promise; await onImage({ cardId: snapshot.cards[0].id, original: snapshot.cards[0].frontImageUrl, url: remoteImage });
  });
  h.cloud.available = true; const work = h.store.sync(false); await began.promise;
  h.cloud.available = false; await h.store.switchUser(user('b')); release.resolve(); await work;
  assert.equal(h.store.getState().user.uid, 'b'); assert.equal(h.store.getState().cards.length, 0);
  assert.equal(h.store.getState().imageNames[remoteImage], undefined);
  assert.equal(h.durable('a').cards[0].frontImageUrl, storedImage);
  assert.equal(Object.keys(h.durable('a').outbox).length, 2);
});

test('a later image failure preserves the first durable conversion and the entire pending queue', async () => {
  const otherImage = 'data:image/png;base64,ZGVm'; let attempts = 0;
  const h = await imageHarness(async (_, snapshot, active, onImage) => {
    attempts++;
    if (snapshot.cards[0].frontImageUrl === storedImage) await onImage({ cardId: snapshot.cards[0].id, original: snapshot.cards[0].frontImageUrl, url: remoteImage });
    if (attempts === 1) throw Error('second image failed');
    await onImage({ cardId: snapshot.cards[0].id, original: snapshot.cards[0].backImageUrl, url: 'https://example.com/second.png' });
  });
  await h.store.updateCard(h.store.getState().cards[0].id, { backImageUrl: otherImage, imageUrl: otherImage });
  h.cloud.available = true; await h.store.sync(false);
  assert.equal(h.store.getState().cards[0].frontImageUrl, remoteImage); assert.equal(h.store.getState().cards[0].backImageUrl, otherStoredImage);
  assert.equal(Object.keys(h.store.getState().outbox).length, 2);
  const saved = h.durable('a'); assert.equal(saved.cards[0].frontImageUrl, remoteImage);
  await h.store.sync(false); assert.equal(h.store.getState().cards[0].backImageUrl, 'https://example.com/second.png');
  assert.equal(Object.keys(h.store.getState().outbox).length, 0);
});

test('failed acknowledgement persistence keeps the durable URL and its pending operation', async () => {
  const h = await imageHarness(async (_, snapshot, active, onImage) => {
    await onImage({ cardId: snapshot.cards[0].id, original: snapshot.cards[0].frontImageUrl, url: remoteImage });
    h.storage.save = async () => { throw Error('ack disk full'); };
  });
  const write = h.storage.save;
  h.cloud.available = true; await h.store.sync(false);
  assert.equal(h.store.getState().status, 'error'); assert.equal(h.store.getState().cards[0].frontImageUrl, remoteImage);
  assert.equal(Object.keys(h.durable('a').outbox).length, 2);
  h.storage.save = write; h.cloud.push = async (_, snapshot) => assert.equal(snapshot.cards[0].frontImageUrl, remoteImage);
  await h.store.sync(false); assert.equal(Object.keys(h.store.getState().outbox).length, 0);
});

test('delayed push resolution without record callback clears A outbox after logout without affecting B, and preserves newer relogin edits', async () => {
  const entered1 = deferred(), release1 = deferred(), entered2 = deferred(), release2 = deferred();
  const pushed = [];
  const { store, cloud, durable } = harness({
    push: async (uid, snapshot) => {
      pushed.push({ uid, title: snapshot.sets[0]?.title });
      if (pushed.length === 1) { entered1.resolve(); await release1.promise; }
      else if (pushed.length === 2) { entered2.resolve(); await release2.promise; }
    },
    pull: async uid => uid === 'a' ? { folders: [], sets: [{ id: 's1', title: 'remote A', createdAt: 0, updatedAt: 0 }], cards: [] } : { folders: [], sets: [], cards: [] },
  });
  await store.switchUser(user('a'));
  const setId = await store.saveSet(undefined, { title: 'first' }, [item()]);
  cloud.available = true;
  const sync1 = store.sync(false);
  await entered1.promise;

  cloud.available = false;
  await store.switchUser(null);
  await store.switchUser(user('b'));
  await store.saveSet(undefined, { title: 'B set' }, [item()]);
  const bSnap = durable('b');

  release1.resolve();
  await sync1;
  assert.equal(store.getState().sets[0].title, 'B set');
  assert.deepEqual(durable('b'), bSnap);
  assert.deepEqual(durable('a').outbox, {});

  // Scenario 2: A relogs in, edits before first request resolves
  await store.switchUser(user('a'));
  cloud.available = true;
  await store.saveSet(setId, { title: 'v1' }, [item()]);
  const firstPush = store.sync(false);
  await entered2.promise;
  await store.switchUser(null);
  await store.switchUser(user('a'));
  await store.saveSet(setId, { title: 'v2' }, [item()]);
  release2.resolve();
  await firstPush;
  await store.sync(false);
  assert.equal(pushed.at(-1).title, 'v2');
  assert.deepEqual(store.getState().outbox, {});
});
test('snapshots saved before the deck-to-set rename load as sets and persist in the new shape', async () => {
  const map = new Map();
  const legacyCard = { id: 'card-1', deckId: 'deck-1', termRichText: '<p>q</p>', definitionRichText: '<p>a</p>', learned: true, order: 0 };
  map.set(accountKey(), JSON.stringify({ folders: [], decks: [{ id: 'deck-1', title: '옛 덱', folderId: null, createdAt: 1, updatedAt: 1 }],
    cards: [legacyCard], cardConflicts: { 'card-1': { ...legacyCard, learned: false } }, imageCache: {}, revision: 3,
    outbox: { 'decks:deck-1': { kind: 'decks', id: 'deck-1', revision: 3, deleted: false, writeState: 'unsent' } },
    preferences: { lastStudiedDeckId: 'deck-1', deckSort: 'name-asc', folderDeckSort: 'date-asc' } }));
  const { store, durable } = harness({}, map); await store.switchUser(null);
  const state = store.getState();
  assert.equal(state.error, null);
  assert.equal(state.sets[0].title, '옛 덱');
  assert.equal(state.cards[0].setId, 'deck-1'); assert.equal('deckId' in state.cards[0], false);
  assert.equal(state.cardConflicts['card-1'].setId, 'deck-1');
  assert.deepEqual(Object.keys(state.outbox), ['sets:deck-1']); assert.equal(state.outbox['sets:deck-1'].kind, 'sets');
  assert.deepEqual(state.preferences, { lastStudiedSetId: 'deck-1', setSort: 'name-asc', folderSetSort: 'date-asc' });
  // A legacy learned card without a score reads as 75; an unlearned one stays unrated.
  assert.equal(state.cards[0].familiarity, 75); assert.equal('familiarityAt' in state.cards[0], false); assert.equal('learned' in state.cards[0], false);
  assert.equal(state.cardConflicts['card-1'].familiarity, undefined);
  await store.recordReview('card-1', { kind: 'choice', correct: false });
  const saved = durable();
  assert.equal('decks' in saved, false); assert.equal(saved.sets.length, 1); assert.equal(saved.cards[0].setId, 'deck-1');
  // The legacy score stays as the start state; the answer lands in memory.
  assert.equal(saved.cards[0].familiarity, 75); assert.equal(saved.cards[0].memory.reps, 2);
});
test('snapshots that are missing required collections still report unreadable storage', async () => {
  const map = new Map([[accountKey(), JSON.stringify({ folders: [], cards: [], revision: 0, outbox: {} })]]);
  const { store } = harness({}, map);
  await assert.rejects(store.switchUser(null), /읽을 수 없습니다/);
});

test('a library error while opening is shown with what it means, and still rejects as it was', async () => {
  const { store, storage } = harness();
  const broken = new Error('Error code 14: unable to open database file');
  const { load } = storage;
  storage.load = async () => { throw broken; };
  await assert.rejects(store.switchUser(null), error => error === broken);
  assert.deepEqual([store.getState().ready, store.getState().error],
    [false, `기기에 저장된 자료를 열지 못했습니다. 자료는 지워지지 않았습니다.\n${broken.message}`]);
  storage.load = load;
  await store.switchUser(null);
  assert.deepEqual([store.getState().ready, store.getState().error], [true, null]);
});
test('our own messages about data that cannot be opened are shown as they are', async () => {
  const shown = async h => { await assert.rejects(h.store.switchUser(null)); return h.store.getState().error; };
  assert.equal(await shown(harness({}, new Map([[accountKey(), '{broken']]))), '기기에 저장된 데이터를 읽을 수 없습니다. 저장소를 확인한 뒤 다시 시도해 주세요.');

  const newer = harness();
  await newer.db.exec('PRAGMA user_version = 99');
  assert.equal(await shown(newer), '이 자료는 더 새로운 앱에서 저장되었습니다. 앱을 업데이트해 주세요.');

  const changed = harness({}, new Map([[accountKey(), JSON.stringify({ ...emptySnapshot(), revision: 3 })]]));
  const { run } = changed.db;
  changed.db.run = (sql, params) => run(sql, params.map(value => value === 3 ? 4 : value));
  assert.equal(await shown(changed), '옮긴 자료가 이전 자료와 달라 저장하지 않았습니다. 이전 자료는 그대로 있습니다.');
});

test('recordReview stores memory and queues a progress write', async () => {
  const { store } = harness(); await store.switchUser(user('a'));
  await store.saveSet(undefined, { title: '세트' }, [item('A'), item('B')]);
  const [a, b] = store.getState().cards;
  const before = Date.now();
  await store.recordReview(a.id, correctChoice);
  let card = store.getState().cards.find(c => c.id === a.id);
  assert.equal(card.memory.reps, 1);
  assert.ok(card.memory.lastReview >= before && card.memory.lastReview <= Date.now());
  assert.equal(card.familiarity, undefined); assert.equal(card.familiarityAt, undefined);
  await store.recordReview(a.id, { kind: 'choice', correct: false });
  card = store.getState().cards.find(c => c.id === a.id);
  assert.equal(card.memory.reps, 2); assert.equal(card.memory.lapses, 1);
  assert.equal(store.getState().cards.find(c => c.id === b.id).memory, undefined);
  // A card created offline keeps its full write; a synced card's rating is progress-only.
  assert.equal(store.getState().outbox[`cards:${a.id}`].learnedOnly, undefined);
});
test("recordReview keeps whether today's cards were answered right, first answers only", async () => {
  const { store, durable } = harness(); await store.switchUser(user('a'));
  await store.saveSet(undefined, { title: '세트' }, [item('A'), item('B')]);
  const [a, b] = store.getState().cards;
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const folder = { newPerDay: 2, reviewPerDay: 0, bundles: { new: [a.id, b.id] }, done: [] };
  await store.saveToday({ day, folders: { none: folder } });
  await Promise.all([store.recordReview(a.id, correctChoice), store.recordReview(b.id, { kind: 'choice', correct: false })]);
  await store.recordReview(b.id, correctChoice);
  const results = { [a.id]: true, [b.id]: false };
  assert.deepEqual(store.getState().preferences.today.results, results);
  assert.deepEqual(durable('a').preferences.today.results, results);
});
test('a rating on a synced card is queued as a progress-only operation', async () => {
  const { store, cloud } = harness(); await store.switchUser(user('a'));
  await store.saveSet(undefined, { title: '세트' }, [item('A')]);
  cloud.pull = async () => ({ folders: store.getState().folders, sets: store.getState().sets, cards: store.getState().cards });
  cloud.available = true; await store.sync(false); store.setOnline(false);
  const id = store.getState().cards[0].id;
  await store.recordReview(id, correctChoice);
  assert.equal(store.getState().outbox[`cards:${id}`].learnedOnly, true);
  await store.updateCard(id, { memory: { stability: 3, difficulty: 5, due: 9, lastReview: 5, reps: 3, lapses: 0 } });
  assert.equal(store.getState().outbox[`cards:${id}`].learnedOnly, true);
  await store.updateCard(id, { memory: { stability: 4, difficulty: 5, due: 9, lastReview: 6, reps: 4, lapses: 0 }, termRichText: '<p>changed</p>' });
  assert.equal(store.getState().outbox[`cards:${id}`].learnedOnly, undefined);
});
test('recordReview on a missing card leaves storage and the queue untouched', async () => {
  const { store, durable } = harness(); await store.switchUser(user('a'));
  await store.saveSet(undefined, { title: '세트' }, [item('A')]);
  const before = durable('a');
  await store.recordReview('card-deleted-elsewhere', correctChoice);
  assert.deepEqual(durable('a'), before);
  assert.equal(store.getState().outbox['cards:card-deleted-elsewhere'], undefined);
});
test("saveSet keeps a card's memory when its text changes", async () => {
  const { store, cloud } = harness(); await store.switchUser(user('a'));
  const id = await store.saveSet(undefined, { title: '세트' }, [item('A'), item('B')]);
  cloud.pull = async () => ({ folders: store.getState().folders, sets: store.getState().sets, cards: store.getState().cards });
  cloud.available = true; await store.sync(false); store.setOnline(false);
  const [a] = store.getState().cards;
  await store.recordReview(a.id, correctChoice);
  const rated = store.getState().cards.find(c => c.id === a.id);
  // The editor form holds card text only; scores are never part of an edit.
  const items = store.getState().cards.map(({ id, termRichText, definitionRichText }) =>
    ({ id, termRichText: id === a.id ? '<p>edited</p>' : termRichText, definitionRichText }));
  await store.saveSet(id, { title: '세트' }, items);
  const saved = store.getState().cards.find(c => c.id === a.id);
  assert.equal(saved.termRichText, '<p>edited</p>');
  assert.deepEqual(saved.memory, rated.memory);
  assert.equal(store.getState().outbox[`cards:${a.id}`].learnedOnly, undefined);
});
test('a new card never inherits a score from the editor form', async () => {
  const { store } = harness(); await store.switchUser(null);
  // A duplicated card in the editor carries its source's fields under a temporary id.
  await store.saveSet(undefined, { title: '세트' }, [{ ...item('A'), id: 'temp-1', familiarity: 60, familiarityAt: 3, memory: { stability: 3, difficulty: 5, due: 9, lastReview: 1, reps: 2, lapses: 0 } }]);
  const [card] = store.getState().cards;
  for (const field of ['memory', 'familiarity', 'familiarityAt']) assert.equal(field in card, false, field);
});
test('resetProgress removes the score fields and a reset card does not reload as 75', async () => {
  const { store, cloud, map } = harness(); await store.switchUser(user('a'));
  const id = await store.saveSet(undefined, { title: '세트' }, [item('A')]);
  cloud.pull = async () => ({ folders: store.getState().folders, sets: store.getState().sets, cards: store.getState().cards });
  cloud.available = true; await store.sync(false); store.setOnline(false);
  const cardId = store.getState().cards[0].id;
  await store.recordReview(cardId, correctChoice);
  await store.resetProgress(id);
  const reset = store.getState().cards[0];
  for (const field of ['memory', 'familiarity', 'familiarityAt', 'learned']) assert.equal(field in reset, false, field);
  assert.equal(store.getState().outbox[`cards:${cardId}`].learnedOnly, true);
  const restarted = harness({}, map).store; await restarted.switchUser(user('a'));
  assert.equal(restarted.getState().cards[0].familiarity, undefined);
});
test('a folder keeps its daily amounts when only its text is saved', async () => {
  const { store } = harness(); await store.switchUser(user('a'));
  const id = await store.saveFolder(undefined, '행정학', '', {}, { dailyNew: 40, dailyReview: 100 });
  await store.saveFolder(id, '행정학 기본', '');
  const [folder] = store.getState().folders;
  assert.deepEqual([folder.title, folder.dailyNew, folder.dailyReview], ['행정학 기본', 40, 100]);
});
test("today's picks persist per account in preferences", async () => {
  const { store, map } = harness(); await store.switchUser(user('a'));
  const today = { day: '2026-12-17', folders: { f1: { newPerDay: 10, reviewPerDay: 50, bundles: { choice: ['c1'], list: ['c2'] }, done: ['choice'] } } };
  await store.saveToday(today);
  const restarted = harness({}, map).store; await restarted.switchUser(user('a'));
  assert.deepEqual(restarted.getState().preferences.today, today);
  await restarted.switchUser(user('b'));
  assert.equal(restarted.getState().preferences.today, undefined);
});
test('a legacy-only card is not queued after load', async () => {
  const { store, durable } = harness(); await store.switchUser(user('a'));
  await store.saveSet(undefined, { title: '세트' }, [item('A')]);
  const id = store.getState().cards[0].id;
  const saved = durable('a');
  saved.cards[0] = { ...saved.cards[0], familiarity: 80, familiarityAt: 1 };
  saved.outbox = {};
  const stored = new Map([[accountKey('a'), JSON.stringify(saved)]]);
  const restarted = harness({}, stored).store; await restarted.switchUser(user('a'));
  const card = restarted.getState().cards.find(c => c.id === id);
  assert.equal(card.familiarity, 80); assert.equal('memory' in card, false);
  assert.deepEqual(restarted.getState().outbox, {});
});
test('stored memory is validated on load: a broken memory is dropped', async () => {
  const { store, durable } = harness(); await store.switchUser(user('a'));
  await store.saveSet(undefined, { title: '세트' }, [item('A'), item('B')]);
  const good = { stability: 3, difficulty: 5, due: 9, lastReview: 1, reps: 2, lapses: 0 };
  const saved = durable('a');
  saved.outbox = {};
  saved.cards[0] = { ...saved.cards[0], memory: good };
  saved.cards[1] = { ...saved.cards[1], familiarity: 50, familiarityAt: 1, memory: { stability: -1, difficulty: 5 } };
  const stored = new Map([[accountKey('a'), JSON.stringify(saved)]]);
  const restarted = harness({}, stored).store; await restarted.switchUser(user('a'));
  const [first, second] = restarted.getState().cards;
  assert.deepEqual(first.memory, good);
  assert.equal('memory' in second, false); assert.equal(second.familiarity, 50);
});
test("sharing today's list writes only when it brought something, and never into another account", async () => {
  const list = results => { const now = new Date(); return { folders: {}, results,
    day: [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-') }; };
  const { store, storage, cloud } = harness({ available: true, syncToday: async (_uid, _day, local) => local });
  await store.switchUser(user('a')); await store.sync();
  let writes = 0;
  const { save } = storage;
  storage.save = (...args) => { writes++; return save(...args); };
  await store.saveToday(list({ c1: true })); await store.sync(false);
  assert.equal(writes, 1);

  const reply = deferred();
  const asked = deferred();
  cloud.syncToday = async uid => { if (uid !== 'a') return undefined; asked.resolve(); return reply.promise; };
  await store.saveToday(list({ c1: true, c2: false }));
  await asked.promise;
  await store.switchUser(user('b'));
  reply.resolve(list({ c9: true })); await store.sync(); await tick();
  assert.equal(store.getState().user.uid, 'b');
  assert.equal(store.getState().preferences.today, undefined);
});

// ---- study log ----

const plain = value => JSON.parse(JSON.stringify(value));
const localToday = () => { const now = new Date(); return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
/** This device's numbers of today. */
const studiedToday = store => { const { studyLog } = store.getState().preferences; return plain(studyLog.days[localToday()][studyLog.device]); };
/** A signed-in store with two cards, both already in the cloud. */
async function studying(transport) {
  const saved = { ...emptySnapshot(), sets: [{ id: 's1', title: 's', folderId: null, createdAt: 1, updatedAt: 1 }],
    cards: ['c1', 'c2'].map((id, order) => ({ ...item(id), id, setId: 's1', order })) };
  const h = harness({ available: true, ...transport }, new Map([[accountKey('a'), JSON.stringify(saved)]]));
  h.cloud.pull = async uid => (uid === 'a' ? { folders: [], sets: h.store.getState().sets, cards: h.store.getState().cards } : { folders: [], sets: [], cards: [] });
  return h;
}
/** Lets everything that is not held open finish; the study log runs beside the sync. */
async function settled() { for (let i = 0; i < 10; i++) await tick(); }
async function withoutWarnings(work) {
  const { warn } = console;
  console.warn = () => {};
  try { await work(); } finally { console.warn = warn; }
}

test('an answer saves the card and the study log in one write', async () => {
  const { store, storage, map } = await studying({ available: false });
  await store.switchUser(user('a'));
  let writes = 0;
  const { save } = storage;
  storage.save = (...args) => { writes++; return save(...args); };
  await store.recordReview('c1', correctChoice);
  assert.equal(writes, 1);
  const restarted = harness({}, map).store;
  await restarted.switchUser(user('a'));
  assert.equal(restarted.getState().cards[0].memory.reps, 1);
  assert.deepEqual(studiedToday(restarted), [1, 1]);
  await restarted.recordReview('c2', { kind: 'choice', correct: false });
  assert.deepEqual(studiedToday(restarted), [2, 1]);
});

test('an answer for a missing card counts for nothing', async () => {
  const { store } = await studying({ available: false });
  await store.switchUser(user('a'));
  const deleting = store.deleteCard('c1');
  await store.recordReview('c1', correctChoice);
  await deleting;
  assert.equal(store.getState().preferences.studyLog, undefined);
});

test('a slow study log does not hold up the sync result', async () => {
  const asked = deferred();
  const reply = deferred();
  const { store } = await studying({ syncStudyLog: async () => { asked.resolve(); return reply.promise; } });
  await store.switchUser(user('a'));
  await asked.promise;
  assert.equal(store.getState().status, 'synced');
  reply.resolve({});
  await store.sync(false);
  assert.equal(store.getState().status, 'synced');
  assert.equal(store.getState().preferences.studyLog, undefined);
});

test('while a slow study log is on its way, the next card goes on', async () => {
  const asked = deferred();
  const reply = deferred();
  const pushed = [];
  const { store } = await studying({
    push: async (_uid, { outbox }) => { pushed.push(...Object.keys(outbox)); },
    syncStudyLog: async () => { asked.resolve(); return reply.promise; },
  });
  await store.switchUser(user('a'));
  await asked.promise;
  await store.recordReview('c1', correctChoice);
  await settled();
  assert.deepEqual(pushed, ['cards:c1']);
  assert.deepEqual(plain(store.getState().outbox), {});
  assert.equal(store.getState().status, 'synced');
  reply.resolve({});
  await settled();
});

test("an old account's slow study log does not hold up the next account", async () => {
  const asked = deferred();
  const reply = deferred();
  const sent = [];
  const { store } = await studying({ syncStudyLog: async uid => {
    sent.push(uid);
    if (uid !== 'a') return {};
    asked.resolve();
    return reply.promise;
  } });
  await store.switchUser(user('a'));
  await asked.promise;
  await store.switchUser(user('b'));
  await settled();
  assert.equal(store.getState().status, 'synced');
  assert.deepEqual(sent, ['a', 'b']);
  reply.resolve({});
  await settled();
});

test('a refused study log is no sync error and is not repeated', async () => {
  let calls = 0;
  const { store } = await studying({ syncStudyLog: async () => { calls++; throw Error('missing rules'); } });
  await withoutWarnings(async () => {
    await store.switchUser(user('a')); await store.sync();
    calls = 0;
    await store.recordReview('c1', correctChoice); await store.sync(false); await tick(); await store.sync(false);
    assert.equal(calls, 1);
    assert.deepEqual([store.getState().status, store.getState().error], ['synced', null]);
    await store.recordReview('c2', correctChoice); await store.sync(false); await tick(); await store.sync(false);
  });
  assert.equal(calls, 2);
  assert.deepEqual(studiedToday(store), [2, 2]);
});

test('an answer given while the log is on its way goes next', async () => {
  const sent = [];
  const asked = deferred();
  const reply = deferred();
  const { store } = await studying({ syncStudyLog: async (_uid, days) => {
    const [count] = Object.values(days[localToday()] ?? {});
    if (!count) return {};
    sent.push(count[0]);
    if (sent.length === 1) { asked.resolve(); await reply.promise; }
    return plain(days);
  } });
  await store.switchUser(user('a')); await store.sync();
  await store.recordReview('c1', correctChoice);
  await asked.promise;
  await store.recordReview('c2', correctChoice);
  reply.resolve();
  await store.sync(false); await tick(); await store.sync(false);
  assert.deepEqual(sent, [1, 2]);
  assert.deepEqual(studiedToday(store), [2, 2]);
});

test('a study log that arrives after an account switch is dropped', async () => {
  const asked = deferred();
  const reply = deferred();
  const { store, durable } = await studying({ syncStudyLog: async uid => {
    if (uid !== 'a') return {};
    asked.resolve();
    return reply.promise;
  } });
  await store.switchUser(user('a'));
  await asked.promise;
  await store.switchUser(user('b'));
  reply.resolve({ '2026-12-01': { phone: [4, 2] } });
  await store.sync(); await tick();
  assert.equal(store.getState().user.uid, 'b');
  assert.equal(store.getState().preferences.studyLog, undefined);
  assert.equal(durable('a').preferences.studyLog, undefined);
});

test('a study log that cannot be stored is no sync error', async () => {
  const { store, storage } = await studying({ syncStudyLog: async () => {
    storage.save = async () => { throw Error('disk full'); };
    return { '2026-12-01': { phone: [4, 2] } };
  } });
  await withoutWarnings(async () => { await store.switchUser(user('a')); await store.sync(); });
  assert.deepEqual([store.getState().status, store.getState().error], ['synced', null]);
});

// ---- device storage ----

const cardSet = (id, fields = {}) => ({ id, title: id, folderId: null, createdAt: 1, updatedAt: 1, ...fields });
/** Account a of a library whose cards are all in the cloud. */
const library = (count, fields = {}) => new Map([[accountKey('a'), JSON.stringify({ ...emptySnapshot(), sets: [cardSet('s1')],
  cards: Array.from({ length: count }, (_, i) => ({ ...item(`${i}`), id: `c${String(i).padStart(4, '0')}`, setId: 's1', order: i })), ...fields })]]);
/** An uploaded picture whose original is on this device. */
const usedImage = { imageCache: { [remoteImage]: originalImage }, cards: [{ ...item(), id: 'c0000', setId: 's1', order: 0, backImageUrl: remoteImage }] };
const writtenTables = db => db.log.map(([sql]) => sql.match(/(?:INTO|FROM|UPDATE) (\w+)/)[1]).sort();
const dataOf = ({ folders, sets, cards, imageNames, cardConflicts, outbox, revision, preferences }) =>
  ({ folders, sets, cards, imageNames, cardConflicts, outbox, revision, preferences });
/** Holds every picture written from now on until `release`. */
function holdFiles({ port }) {
  const { write } = port;
  const began = deferred(), gate = deferred();
  port.write = async (...args) => { began.resolve(); await gate.promise; return write(...args); };
  return { began: began.promise, release: gate.resolve };
}

test('one answer among 2,000 cards writes its card, its queue entry and the account', async () => {
  const { store, db } = harness({}, library(2000)); await store.switchUser(user('a'));
  db.log.length = 0;
  await store.recordReview('c1000', correctChoice);
  assert.deepEqual(writtenTables(db), ['accounts', 'items', 'outbox']);
});

test('a download writes only the items that differ and keeps the objects of the rest', async () => {
  const { store, cloud, db, durable } = harness({}, library(3)); await store.switchUser(user('a'));
  const before = store.getState();
  const download = () => structuredClone({ folders: before.folders, sets: before.sets, cards: before.cards });
  cloud.pull = async () => download();
  cloud.available = true; db.log.length = 0;
  await store.sync();
  assert.deepEqual(writtenTables(db), []);
  assert.equal(store.getState().cards, before.cards); assert.equal(store.getState().sets, before.sets);

  cloud.pull = async () => { const data = download(); data.cards[1].termRichText = '<p>new</p>'; return data; };
  await store.sync();
  assert.deepEqual(writtenTables(db), ['items']);
  const { cards } = store.getState();
  assert.equal(cards[0], before.cards[0]); assert.equal(cards[1].termRichText, '<p>new</p>'); assert.equal(cards[2], before.cards[2]);
  assert.equal(durable('a').cards[1].termRichText, '<p>new</p>');
});

test('results that arrive after an account switch are stored for their own account only', async () => {
  const entered = deferred(), release = deferred();
  const { store, cloud, durable } = harness({ push: async () => { entered.resolve(); await release.promise; } });
  await store.switchUser(user('a')); await store.saveSet(undefined, { title: 'A' }, [item()]);
  cloud.available = true; const work = store.sync(false); await entered.promise;
  cloud.available = false; await store.switchUser(user('b')); await store.saveSet(undefined, { title: 'B' }, [item()]);
  const state = store.getState(), stored = durable('b'), { cards } = durable('a');
  release.resolve(); await work;
  assert.deepEqual(durable('a').outbox, {}); assert.deepEqual(durable('a').cards, cards);
  assert.deepEqual(durable('b'), stored); assert.deepEqual(dataOf(store.getState()), dataOf(state));
  await store.switchUser(user('a'));
  assert.deepEqual(store.getState().outbox, {}); assert.equal(store.getState().sets[0].title, 'A');
});

test('results that arrive while the account is being opened again are not lost', async () => {
  const entered = deferred(), release = deferred();
  const { store, cloud, durable } = harness({ push: async () => { entered.resolve(); await release.promise; } });
  await store.switchUser(user('a')); await store.saveSet(undefined, { title: 'A' }, [item()]);
  cloud.available = true; const work = store.sync(false); await entered.promise;
  cloud.available = false;
  const switching = store.switchUser(user('a')); release.resolve();
  await Promise.all([work, switching]);
  assert.deepEqual(durable('a').outbox, {});
  assert.deepEqual(plain(dataOf(store.getState())), durable('a'));
});

test('a write that fails halfway changes neither the screen nor the database', async () => {
  const { store, db, durable } = harness({}, library(1, usedImage));
  await store.switchUser(user('a'));
  const { run } = db;
  for (const edit of [
    () => store.recordReview('c0000', correctChoice),
    () => store.saveSet('s1', { title: 'new' }, [{ ...item('new'), frontImageUrl: 'data:image/png;base64,ZGVm' }]),
    () => store.updateCard('c0000', { frontImageUrl: 'data:image/png;base64,ZGVm' }),
  ]) {
    const state = dataOf(store.getState()), stored = durable('a');
    db.run = async (sql, params) => { if (/ accounts /.test(sql)) throw Error('disk full'); return run(sql, params); };
    await assert.rejects(edit(), /disk full/);
    db.run = run;
    for (const key of Object.keys(state)) assert.equal(store.getState()[key], state[key], key);
    assert.match(store.getState().error, /기기 저장에 실패/);
    assert.deepEqual(durable('a'), stored);
  }
  await store.recordReview('c0000', correctChoice);
  assert.equal(durable('a').revision, 1); assert.equal(store.getState().error, null);
});

test('a picture that cannot be written fails the save and is reported', async () => {
  const h = harness({}, library(1)); await h.store.switchUser(user('a'));
  const stored = h.durable('a');
  h.port.write = async () => { throw Error('no space'); };
  await assert.rejects(h.store.updateCard('c0000', { frontImageUrl: originalImage }), /no space/);
  assert.match(h.store.getState().error, /기기 저장에 실패/);
  assert.deepEqual(h.durable('a'), stored);
});

test('an edit with a picture is refused if the account changes while the file is written', async () => {
  for (const edit of [
    store => store.saveSet(undefined, { title: 'A' }, [{ ...item(), frontImageUrl: originalImage }]),
    store => store.updateCard('c0000', { termRichText: `<img src="${originalImage}">` }),
  ]) {
    const h = harness({}, library(1)); await h.store.switchUser(user('a'));
    const stored = h.durable('a');
    const files = holdFiles(h);
    const refused = assert.rejects(edit(h.store), /계정이 변경되었습니다/);
    await files.began;
    await h.store.switchUser(user('b')); const empty = h.durable('b');
    files.release(); await refused;
    assert.deepEqual(h.durable('b'), empty); assert.deepEqual(h.durable('a'), stored);
    assert.equal(h.store.getState().error, null);
  }
});

test('a picture chosen for one account is not handed to the next', async () => {
  const h = harness(); await h.store.switchUser(user('a'));
  const picked = h.store.resolveImage(await h.store.saveImage(await photo(h, 'abc')));
  assert.equal(await contents(picked), 'abc'); assert.match(picked, /\/user-a\/[0-9a-f]{64}\.jpg$/);
  const { copy } = h.port;
  const began = deferred(), gate = deferred();
  h.port.copy = async (...args) => { began.resolve(); await gate.promise; return copy(...args); };
  const refused = assert.rejects(h.store.saveImage(await photo(h, 'def')), /계정이 변경되었습니다/);
  await began.promise; await h.store.switchUser(user('b')); gate.resolve();
  await refused;
});
/** A picture outside the app's own folders, as the picker returns it. */
async function photo({ port }, text) {
  await port.write(`picked/${text}.jpg`, Buffer.from(text));
  return `${port.root}/picked/${text}.jpg`;
}

test('changing one field to a picture leaves the fields the edit does not name', async () => {
  const { store } = harness({}, library(1)); await store.switchUser(user('a'));
  const [before] = store.getState().cards;
  await store.updateCard('c0000', { frontImageUrl: originalImage });
  assert.deepEqual(plain(store.getState().cards[0]), { ...before, frontImageUrl: storedImage });
});

test('edits without data: pictures are applied in the order they were made', async () => {
  const { store } = harness(); await store.switchUser(null);
  const saving = store.saveSet(undefined, { title: 'first' }, [{ ...item(), frontImageUrl: storedImage }]);
  const folder = store.saveFolder(undefined, 'second', '');
  const [setId, folderId] = await Promise.all([saving, folder]);
  const { outbox } = store.getState();
  assert.deepEqual([outbox[`sets:${setId}`].revision, outbox[`folders:${folderId}`].revision], [1, 2]);
});

test('a draft finished after an account switch goes to the account of its key, with its pictures', async () => {
  const h = harness(); await h.store.switchUser(user('a'));
  const key = h.store.draftKey();
  await h.store.switchUser(user('b'));
  const before = h.durable('b');
  await h.store.writeDraft(key, { title: 'draft', description: '', folderId: null, cards: [{ ...item(), frontImageUrl: originalImage }], savedAt: 1 });
  assert.equal(await h.store.readDraft(h.store.draftKey()), null);
  assert.equal((await h.store.readDraft(key)).cards[0].frontImageUrl, storedImage);
  assert.equal(await h.images.readDataUrl('a', nameOf('abc', 'jpg')), originalImage);
  assert.equal(await h.images.readDataUrl('b', nameOf('abc', 'jpg')), null);
  assert.deepEqual(h.durable('b'), before);
});

test('a picture added offline is the same file before and after its upload and after a restart', async () => {
  const h = await imageHarness(async (_, snapshot, active, onImage) => onImage({ cardId: snapshot.cards[0].id, original: snapshot.cards[0].frontImageUrl, url: remoteImage }));
  const shown = store => store.resolveImage(store.getState().cards[0].frontImageUrl);
  const file = shown(h.store);
  assert.match(file, /^file:/); assert.equal(await contents(file), 'abc');
  h.cloud.available = true; await h.store.sync(false);
  assert.equal(h.store.getState().cards[0].frontImageUrl, remoteImage); assert.equal(shown(h.store), file);
  const restarted = harness({}, h.map).store; await restarted.switchUser(user('a'));
  assert.equal(shown(restarted), file); assert.equal(await contents(file), 'abc');
});

test("a server card's data: picture is kept as a file once it is uploaded", async () => {
  const map = library(1);
  const { store, cloud, durable } = harness({ push: async (_, snapshot, active, onImage) =>
    onImage({ cardId: 'c0000', original: originalImage, url: remoteImage }) }, map);
  await store.switchUser(user('a'));
  cloud.pull = async () => { const { folders, sets, cards } = store.getState(); return { folders, sets, cards: cards.map(card => ({ ...card, frontImageUrl: originalImage })) }; };
  cloud.available = true; await store.sync();
  assert.equal(durable('a').cards[0].frontImageUrl, originalImage);
  await store.updateCard('c0000', { termRichText: '<p>edited</p>' }); await store.sync(false);
  assert.equal(durable('a').cards[0].frontImageUrl, remoteImage);
  assert.deepEqual(durable('a').imageNames, { [remoteImage]: nameOf('abc', 'jpg') });
  assert.equal(await contents(store.resolveImage(remoteImage)), 'abc');
});

test('image addresses are told apart, and a missing file falls back to its remote address', async () => {
  const gone = `local-image:${nameOf('gone', 'png')}`;
  const { store, port } = harness({}, library(1, usedImage)); await store.switchUser(user('a'));
  assert.deepEqual([remoteImage, gone, 'local-image:../x', 'https://example.com/other.jpg', originalImage, 'constructor'].map(store.isLocalImage), [true, true, false, false, false, false]);
  assert.deepEqual([remoteImage, gone, originalImage, `${port.root}/user-a/x.jpg`].map(store.isImage), [true, true, true, true]);
  assert.deepEqual(['local-image:../x', 'file:///etc/hosts', `${port.root}/../x.jpg`, 'http://example.com/a.jpg'].map(store.isImage), [false, false, false, false]);
  for (const url of ['https://example.com/other.jpg', 'local-image:../x', 'constructor']) assert.equal(store.resolveImage(url), url);
  assert.equal(await store.loadImage(remoteImage), originalImage);
  assert.equal(await store.loadImage(gone), null);
  await fs.rm(fileURLToPath(store.resolveImage(remoteImage)));
  assert.equal(await store.loadImage(remoteImage), remoteImage);
});

test('after a restart a picture whose file is gone is shown from its remote address, and nothing is queued for it', async () => {
  const map = library(1, usedImage);
  const first = harness({}, map); await first.store.switchUser(user('a'));
  const before = first.durable('a');
  await fs.rm(fileURLToPath(first.store.resolveImage(remoteImage)));
  const { store, durable } = harness({}, map); await store.switchUser(user('a'));
  assert.equal(store.resolveImage(remoteImage), remoteImage);
  assert.equal(store.isLocalImage(remoteImage), false);
  assert.equal(await store.loadImage(remoteImage), remoteImage);
  assert.deepEqual(durable('a'), { ...before, imageNames: {} });
});

test('drafts that could not be moved are announced until dismissed', async () => {
  const map = library(1);
  for (const id of ['s1', 's2']) map.set(`${accountKey('a')}:draft:${id}`, '{broken');
  const { store, cloud } = harness({}, map);
  cloud.pull = async () => { const { folders, sets, cards } = store.getState(); return { folders, sets, cards }; };
  cloud.available = true;
  await store.switchUser(user('a')); await store.sync();
  assert.equal(store.getState().status, 'synced');
  assert.equal(store.getState().notice, '임시 저장본 2개를 옮기지 못했습니다');
  store.dismissNotice(); assert.equal(store.getState().notice, null);
});

test('an account opens even if its pictures cannot be cleaned', async () => {
  const { store, storage } = harness({}, library(1, { imageCache: { [remoteImage]: originalImage } }));
  storage.cleanImages = async () => { throw Error('busy'); };
  await withoutWarnings(() => store.switchUser(user('a')));
  assert.equal(store.getState().ready, true); assert.equal(store.getState().cards.length, 1);
  assert.deepEqual(store.getState().imageNames, { [remoteImage]: nameOf('abc', 'jpg') });
});

test('the addresses left by the cleaning are the ones the next save starts from', async () => {
  const { store, durable } = harness({}, library(1, { imageCache: { [remoteImage]: originalImage } }));
  await store.switchUser(user('a'));
  assert.deepEqual(store.getState().imageNames, {});
  await store.recordReview('c0000', correctChoice);
  assert.deepEqual(plain(dataOf(store.getState())), durable('a'));
});
