const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHarness, seed, deferred, tick } = require('./support.cjs');
const { DELETE_FIELD } = require('../../../tests/learned-sync-fixture.cjs');

const correctChoice = { kind: 'choice', correct: true };

test('failed writes remain durable and retry successfully', async () => {
  let fail = true;
  const h = createHarness({ commitChanges: async () => { if (fail) throw Error('network'); } });
  h.store.getState().setUser({ uid: 'a' });
  const id = await h.store.getState().addSet({ title: 'set' }, [seed.card]);
  await h.store.getState().flushPendingSync();
  assert.equal(h.store.getState().syncStatus, 'error');
  assert.ok(h.store.getState().pendingSync.setIds.includes(id));
  const reloaded = createHarness({}, h.storage);
  reloaded.store.getState().setUser({ uid: 'a' });
  assert.ok(reloaded.store.getState().pendingSync.setIds.includes(id));
  fail = false;
  await h.store.getState().flushPendingSync();
  assert.equal(h.store.getState().pendingSync.setIds.length, 0);
});

test('offline set replacement queues removed cards and progress reset', async () => {
  const h = createHarness();
  h.store.getState().setUser({ uid: 'a' });
  const id = await h.store.getState().addSet({ title: 'set' }, [seed.card, seed.card]);
  await h.store.getState().flushPendingSync();
  h.navigator.onLine = false;
  const [first, second] = h.store.getState().cards;
  await h.store.getState().saveSetWithCards(id, { title: 'set' }, [first]);
  assert.ok(h.store.getState().pendingSync.deletedCardIds.includes(second.id));
  assert.ok(!h.store.getState().pendingSync.cardIds.includes(second.id));
  await h.store.getState().recordReview(first.id, correctChoice);
  assert.equal(h.store.getState().cards[0].memory.reps, 1);
  await h.store.getState().resetSetProgress(id);
  const reset = h.store.getState().cards[0];
  for (const field of ['memory', 'familiarity', 'familiarityAt', 'learned']) assert.equal(field in reset, false, field);
  assert.ok(h.store.getState().pendingSync.cardIds.includes(first.id));
  assert.ok(h.store.getState().pendingSync.learnedOnlyCardIds.includes(first.id));
  // A reset card must not read back as a legacy learned card after a restart.
  const reloaded = createHarness({}, h.storage);
  reloaded.store.getState().setUser({ uid: 'a' });
  assert.equal(reloaded.store.getState().cards.find(card => card.id === first.id).familiarity, undefined);
});

test('recordReview stores memory and queues a progress write', async () => {
  const h = createHarness();
  h.navigator.onLine = false;
  const snapshot = seed.snapshot();
  snapshot.cards = snapshot.cards.map(({ learned, ...card }) => card);
  h.storage.set('flashcards_account_v1:user:a', JSON.stringify(snapshot));
  h.store.getState().setUser({ uid: 'a' });
  const before = Date.now();
  await h.store.getState().recordReview('c1', correctChoice);
  let card = h.store.getState().cards.find(item => item.id === 'c1');
  assert.equal(card.memory.reps, 1);
  assert.ok(card.memory.lastReview >= before && card.memory.lastReview <= Date.now());
  assert.equal(card.familiarity, undefined);
  assert.equal(card.familiarityAt, undefined);
  await h.store.getState().recordReview('c1', { kind: 'choice', correct: false });
  card = h.store.getState().cards.find(item => item.id === 'c1');
  assert.equal(card.memory.reps, 2);
  assert.equal(card.memory.lapses, 1);
  assert.deepEqual([...h.store.getState().pendingSync.cardIds], ['c1']);
  assert.deepEqual([...h.store.getState().pendingSync.learnedOnlyCardIds], ['c1']);
  assert.equal(h.store.getState().cards.find(item => item.id === 'c2').memory, undefined);
});

test("recordReview keeps whether today's cards were answered right, first answers only", async () => {
  const h = createHarness();
  h.navigator.onLine = false;
  h.storage.set('flashcards_account_v1:user:a', JSON.stringify(seed.snapshot()));
  h.store.getState().setUser({ uid: 'a' });
  const { loadTodayPicks, saveTodayPicks } = h.load(path.join(h.root, 'services/todayStorage.ts'));
  const { localDay } = h.load(path.resolve(__dirname, '../../../packages/types/src/index.ts'));
  const folder = { newPerDay: 2, reviewPerDay: 0, bundles: { new: ['c1', 'c2'] }, done: [] };
  saveTodayPicks('a', { day: localDay(Date.now()), folders: { none: folder } });
  const { recordReview } = h.store.getState();
  await Promise.all([recordReview('c1', correctChoice), recordReview('c2', { kind: 'choice', correct: false })]);
  await recordReview('c2', correctChoice);
  assert.equal(JSON.stringify(loadTodayPicks('a').results), JSON.stringify({ c1: true, c2: false }));
});

test('recordReview starts from the legacy score and leaves it on the card', async () => {
  const h = createHarness();
  h.navigator.onLine = false;
  const snapshot = seed.snapshot();
  snapshot.cards = snapshot.cards.map(({ learned, ...card }) =>
    card.id === 'c1' ? { ...card, familiarity: 80, familiarityAt: 1 } : card);
  h.storage.set('flashcards_account_v1:user:a', JSON.stringify(snapshot));
  h.store.getState().setUser({ uid: 'a' });
  await h.store.getState().recordReview('c1', correctChoice);
  const card = h.store.getState().cards.find(item => item.id === 'c1');
  assert.equal(card.familiarity, 80);
  assert.equal(card.familiarityAt, 1);
  assert.equal(card.memory.reps, 2, 'the legacy start state counts as one earlier review');
  assert.ok(card.memory.stability > 21);
});

test('a legacy-only card is not queued after load', async () => {
  const h = createHarness();
  h.navigator.onLine = false;
  const snapshot = seed.snapshot();
  snapshot.cards = snapshot.cards.map(({ learned, ...card }) =>
    card.id === 'c1' ? { ...card, familiarity: 80, familiarityAt: 1 } : card);
  h.storage.set('flashcards_account_v1:user:a', JSON.stringify(snapshot));
  h.store.getState().setUser({ uid: 'a' });
  const card = h.store.getState().cards.find(item => item.id === 'c1');
  assert.equal(card.familiarity, 80);
  assert.equal('memory' in card, false);
  assert.deepEqual([...h.store.getState().pendingSync.cardIds], []);
  assert.deepEqual([...(h.store.getState().pendingSync.learnedOnlyCardIds ?? [])], []);
});

test('stored memory is validated on load: a broken memory is dropped', async () => {
  const h = createHarness();
  h.navigator.onLine = false;
  const good = { stability: 3, difficulty: 5, due: 9, lastReview: 1, reps: 2, lapses: 0 };
  const snapshot = seed.snapshot();
  snapshot.cards = snapshot.cards.map(({ learned, ...card }) => card.id === 'c1' ? { ...card, memory: good }
    : card.id === 'c2' ? { ...card, familiarity: 50, familiarityAt: 1, memory: { stability: -1, difficulty: 5 } } : card);
  h.storage.set('flashcards_account_v1:user:a', JSON.stringify(snapshot));
  h.store.getState().setUser({ uid: 'a' });
  const cards = h.store.getState().cards;
  assert.deepEqual({ ...cards.find(item => item.id === 'c1').memory }, good);
  const broken = cards.find(item => item.id === 'c2');
  assert.equal('memory' in broken, false);
  assert.equal(broken.familiarity, 50);
});

test('updateCard with only progress fields queues a progress-only write', async () => {
  const h = createHarness();
  h.navigator.onLine = false;
  h.storage.set('flashcards_account_v1:user:a', JSON.stringify(seed.snapshot()));
  h.store.getState().setUser({ uid: 'a' });
  await h.store.getState().updateCard('c1', { familiarity: 40, familiarityAt: 5 });
  assert.deepEqual([...h.store.getState().pendingSync.learnedOnlyCardIds], ['c1']);
  await h.store.getState().updateCard('c2', { familiarity: 40, termRichText: 'changed' });
  assert.deepEqual([...h.store.getState().pendingSync.learnedOnlyCardIds], ['c1']);
  assert.deepEqual([...h.store.getState().pendingSync.cardIds], ['c1', 'c2']);
});

test("saveSet keeps a card's familiarity when its text changes", async () => {
  const h = createHarness();
  h.navigator.onLine = false;
  h.storage.set('flashcards_account_v1:user:a', JSON.stringify(seed.snapshot()));
  h.store.getState().setUser({ uid: 'a' });
  await h.store.getState().recordReview('c1', correctChoice);
  const rated = h.store.getState().cards.find(card => card.id === 'c1');
  assert.equal(rated.memory.reps, 1);
  const base = { set: h.store.getState().sets[0], cards: h.store.getState().cards };
  // The editor form holds card text only; scores are never part of an edit.
  const items = h.store.getState().cards.map(({ id, order, termRichText, definitionRichText }) =>
    ({ id, order, termRichText: id === 'c1' ? 'edited text' : termRichText, definitionRichText }));
  await h.store.getState().saveSetWithCards('s1', { title: 'set' }, items, base);
  const saved = h.store.getState().cards.find(card => card.id === 'c1');
  assert.equal(saved.termRichText, 'edited text');
  assert.deepEqual({ ...saved.memory }, { ...rated.memory });
  assert.ok(!h.store.getState().pendingSync.learnedOnlyCardIds?.includes('c1'));
});

test('a stored snapshot with learned:true loads as familiarity 75', async () => {
  const h = createHarness();
  h.navigator.onLine = false;
  const snapshot = seed.snapshot();
  snapshot.cards[0] = { ...snapshot.cards[0], learned: true };
  snapshot.cards[1] = { ...snapshot.cards[1], learned: false };
  h.storage.set('flashcards_account_v1:user:a', JSON.stringify(snapshot));
  h.store.getState().setUser({ uid: 'a' });
  const [first, second] = h.store.getState().cards;
  assert.equal(first.familiarity, 75);
  assert.equal(second.familiarity, undefined);
  for (const card of [first, second]) { assert.equal('familiarityAt' in card, false); assert.equal('learned' in card, false); }
});

test('folder deletion queues set detachment and cascading deletes', async () => {
  const h = createHarness();
  h.store.getState().setUser({ uid: 'a' });
  const folderId = await h.store.getState().addFolder('folder');
  const setId = await h.store.getState().addSet({ title: 'set', folderId }, [seed.card]);
  await h.store.getState().flushPendingSync();
  h.navigator.onLine = false;
  await h.store.getState().deleteFolder(folderId);
  assert.equal(h.store.getState().sets[0].folderId, null);
  assert.ok(h.store.getState().pendingSync.setIds.includes(setId));
  const second = await h.store.getState().addFolder('second');
  await h.store.getState().moveSet(setId, second);
  await h.store.getState().deleteFolder(second, true);
  assert.equal(h.store.getState().cards.length, 0);
  assert.ok(h.store.getState().pendingSync.deletedSetIds.includes(setId));
  assert.equal(h.store.getState().pendingSync.cardIds.length, 0);
});

test('archiving a folder keeps its sets and cards and queues the folder; restoring clears the mark', async () => {
  const h = createHarness();
  h.store.getState().setUser({ uid: 'a' });
  const folderId = await h.store.getState().addFolder('folder');
  const setId = await h.store.getState().addSet({ title: 'set', folderId }, [seed.card]);
  await h.store.getState().flushPendingSync();
  h.navigator.onLine = false;
  await h.store.getState().setFolderArchived(folderId, true);
  assert.equal(typeof h.store.getState().folders[0].archivedAt, 'number');
  assert.equal(h.store.getState().sets[0].id, setId);
  assert.equal(h.store.getState().sets[0].folderId, folderId);
  assert.equal(h.store.getState().cards.length, 1);
  assert.ok(h.store.getState().pendingSync.folderIds.includes(folderId));
  await h.store.getState().setFolderArchived(folderId, false);
  assert.equal('archivedAt' in h.store.getState().folders[0], false);
});

test('an edit during a write is sent again, with one writer at a time', async () => {
  const gate = deferred(); const sent = []; let concurrent = 0; let maximum = 0;
  const h = createHarness({ commitChanges: async snapshot => {
    concurrent++; maximum = Math.max(maximum, concurrent);
    sent.push(snapshot.sets[0].title);
    if (sent.length === 1) await gate.promise;
    concurrent--;
  } });
  h.store.getState().setUser({ uid: 'a' });
  const id = await h.store.getState().addSet({ title: 'first' });
  await tick();
  await h.store.getState().updateSet(id, { title: 'second' });
  gate.resolve();
  await h.store.getState().flushPendingSync();
  assert.deepEqual(sent, ['first', 'second']);
  assert.equal(maximum, 1);
  assert.equal(h.store.getState().pendingSync.setIds.length, 0);
});

test('edits and deletes during a pull invalidate the stale result', async () => {
  const gate = deferred(); let reads = 0; let server = seed.data();
  const h = createHarness({ fetchAllData: async () => ++reads === 1 ? gate.promise : server,
    commitChanges: async snapshot => { server = { folders: snapshot.folders, sets: snapshot.sets, cards: snapshot.cards }; } });
  h.storage.set('flashcards_account_v1:user:a', JSON.stringify(seed.snapshot()));
  h.store.getState().setUser({ uid: 'a' });
  const sync = h.store.getState().initCloudSync(); await tick();
  await h.store.getState().updateCard('c1', { termRichText: 'new' });
  await h.store.getState().deleteCard('c2');
  gate.resolve(seed.data()); await sync;
  assert.equal(h.store.getState().cards.length, 1);
  assert.equal(h.store.getState().cards[0].termRichText, 'new');
  assert.equal(reads, 2);
});

test('logout invalidates old reads and preserves the original account outbox', async () => {
  const gate = deferred();
  const h = createHarness({ fetchAllData: () => gate.promise });
  h.store.getState().setUser({ uid: 'a' });
  const sync = h.store.getState().initCloudSync(); await tick();
  h.navigator.onLine = false;
  await h.store.getState().addSet({ title: 'private' });
  h.store.getState().setUser(null);
  gate.resolve(seed.data()); await sync;
  assert.equal(h.store.getState().sets.length, 0);
  h.store.getState().setUser({ uid: 'b' });
  assert.equal(h.store.getState().sets.length, 0);
  h.store.getState().setUser({ uid: 'a' });
  assert.equal(h.store.getState().sets[0].title, 'private');
  assert.equal(h.store.getState().pendingSync.setIds.length, 1);
});

test('legacy cache is loaded only for its owner', async () => {
  const storage = new Map([['quizlet_flashcards_v1', JSON.stringify({state:{...seed.snapshot(), user:{uid:'a'}}})]]);
  const h = createHarness({}, storage);
  assert.equal(h.store.getState().cards.length, 0);
  h.store.getState().setUser({ uid: 'b' });
  assert.equal(h.store.getState().cards.length, 0);
  h.store.getState().setUser({ uid: 'a' });
  assert.equal(h.store.getState().cards.length, 2);
  assert.ok(storage.has('quizlet_flashcards_v1'));
});

test('local persistence failure does not publish or upload an unsaved mutation', async () => {
  let writes = 0;
  const h = createHarness({ commitChanges: async () => { writes++; } });
  h.store.getState().setUser({ uid: 'a' });
  h.localStorage.setItem = () => { throw Error('quota'); };
  await assert.rejects(h.store.getState().addSet({ title: 'unsaved' }), /quota/);
  await tick();
  assert.equal(h.store.getState().sets.length, 0);
  assert.equal(writes, 0);
});

function createMultiAccountCloudHarness(beforeBatch = async () => {}) {
  const path = require('node:path');
  const auth = { currentUser: { uid: 'a' } };
  const collections = {
    flashcard_folders: new Map([['f1', { id: 'f1', userId: 'a', title: 'folder', createdAt: 1 }]]),
    flashcard_sets: new Map([
      ['s1', { id: 's1', userId: 'a', folderId: 'f1', title: 'set A', createdAt: 1, updatedAt: 1 }],
      ['bs1', { id: 'bs1', userId: 'b', folderId: null, title: 'set B', createdAt: 1, updatedAt: 1 }],
    ]),
    flashcard_cards: new Map([
      ['c1', { id: 'c1', userId: 'a', setId: 's1', order: 0, termRichText: 'original A', definitionRichText: 'answer A', learned: false, contentVersion: 'v0' }],
      ['bc1', { id: 'bc1', userId: 'b', setId: 'bs1', order: 0, termRichText: 'original B', definitionRichText: 'answer B', learned: false, contentVersion: 'bv0' }],
    ]),
  };
  const writes = [];
  const firestore = {
    doc: (_db, name, id) => ({ name, id }),
    collection: (_db, name) => name,
    documentId: () => '__name__',
    where: (field, operator, value) => {
      assert.equal(operator, '==');
      return { field, value };
    },
    query: (name, ...filters) => ({ name, filters }),
    deleteField: () => DELETE_FIELD,
    runTransaction: async () => undefined, getDocsFromServer: async ({ name, filters }) => {
      const docs = Array.from(collections[name], ([id, data]) => ({ id, data }))
        .filter(({ id, data }) => filters.every(({ field, value }) => (field === '__name__' ? id : data[field]) === value))
        .map(({ id, data }) => ({ id, data: () => ({ ...data }) }));
      return { docs, empty: docs.length === 0 };
    },
    updateDoc: async ({ name, id }, data) => {
      writes.push({ kind: 'update', name, id, data: { ...data } });
      collections[name].set(id, { ...collections[name].get(id), ...data });
    },
    deleteDoc: async ({ name, id }) => {
      writes.push({ kind: 'delete', name, id });
      collections[name].delete(id);
    },
    writeBatch: () => {
      const entries = [];
      return {
        set: ({ name, id }, data) => entries.push({ kind: 'set', name, id, data: { ...data } }),
        delete: ({ name, id }) => entries.push({ kind: 'delete', name, id }),
        commit: async () => {
          await beforeBatch(entries);
          for (const entry of entries) {
            writes.push(entry);
            const { kind, name, id, data } = entry;
            if (kind === 'delete') collections[name].delete(id);
            else collections[name].set(id, { ...collections[name].get(id), ...data });
          }
        },
      };
    },
  };
  const storage = new Map([
    ['flashcards_account_v1:user:a', JSON.stringify({
      folders: [collections.flashcard_folders.get('f1')],
      sets: [collections.flashcard_sets.get('s1')],
      cards: [collections.flashcard_cards.get('c1')],
      pendingSync: seed.snapshot().pendingSync,
      pendingVersions: {},
      mutationRevision: 0,
      cardConflicts: {},
    })],
    ['flashcards_account_v1:user:b', JSON.stringify({
      folders: [],
      sets: [collections.flashcard_sets.get('bs1')],
      cards: [{ ...collections.flashcard_cards.get('bc1'), termRichText: 'pending B' }],
      pendingSync: { ...seed.snapshot().pendingSync, cardIds: ['bc1'], writeStates: { 'cards:bc1': 'existing' } },
      pendingVersions: { 'cards:bc1': 1 },
      mutationRevision: 1,
      cardConflicts: {},
    })],
  ]);
  const h = createHarness({}, storage, {
    [path.resolve(__dirname, '../src/services/flashcardService.ts')]: null,
    [path.resolve(__dirname, '../src/lib/firebase.ts')]: { db: {}, auth, isFirebaseConfigured: true },
    [path.resolve(__dirname, '../src/services/storageService.ts')]: {
      uploadDataImage: async () => { throw Error('unexpected upload'); },
      deleteImagesByUrls: async () => {},
    },
    'firebase/firestore': firestore,
  });
  return { h, auth, collections, writes, storage };
}

test('write acknowledgement after logout and switching to B clears A queue without touching B or overwriting later remote edits', async () => {
  const entered = deferred();
  const gate = deferred();
  const { h, auth, collections, writes, storage } = createMultiAccountCloudHarness(async entries => {
    if (entries.some(entry => entry.id === 'c1')) {
      entered.resolve();
      await gate.promise;
    }
  });
  h.store.getState().setUser({ uid: 'a' });
  await h.store.getState().updateCard('c1', { termRichText: 'edited by A' });
  const syncA = h.store.getState().flushPendingSync();
  await entered.promise;

  auth.currentUser = null;
  h.store.getState().setUser(null);
  auth.currentUser = { uid: 'b' };
  h.store.getState().setUser({ uid: 'b' });
  const bStateBefore = {
    sets: h.store.getState().sets,
    cards: h.store.getState().cards,
    pendingSync: h.store.getState().pendingSync,
    pendingVersions: h.store.getState().pendingVersions,
    syncStatus: h.store.getState().syncStatus,
    syncError: h.store.getState().syncError,
  };
  const bDurableBefore = storage.get('flashcards_account_v1:user:b');

  gate.resolve();
  await syncA;

  assert.equal(h.store.getState().user.uid, 'b');
  assert.deepEqual({
    sets: h.store.getState().sets,
    cards: h.store.getState().cards,
    pendingSync: h.store.getState().pendingSync,
    pendingVersions: h.store.getState().pendingVersions,
    syncStatus: h.store.getState().syncStatus,
    syncError: h.store.getState().syncError,
  }, bStateBefore);
  assert.equal(storage.get('flashcards_account_v1:user:b'), bDurableBefore);

  const durableA = JSON.parse(storage.get('flashcards_account_v1:user:a'));
  assert.deepEqual(durableA.pendingSync.cardIds, []);
  const versionFromA = collections.flashcard_cards.get('c1').contentVersion;
  assert.equal(durableA.cards[0].contentVersion, versionFromA);

  collections.flashcard_cards.set('c1', {
    ...collections.flashcard_cards.get('c1'),
    termRichText: 'edited by other device',
    contentVersion: 'v2-other-device',
  });
  const writesBeforeRelogin = writes.length;

  auth.currentUser = null;
  h.store.getState().setUser(null);
  auth.currentUser = { uid: 'a' };
  h.store.getState().setUser({ uid: 'a' });
  await h.store.getState().initCloudSync();
  await h.store.getState().initCloudSync();

  assert.equal(writes.length, writesBeforeRelogin);
  assert.equal(collections.flashcard_cards.get('c1').termRichText, 'edited by other device');
  assert.equal(h.store.getState().cards.find(c => c.id === 'c1').termRichText, 'edited by other device');
  assert.equal(JSON.parse(storage.get('flashcards_account_v1:user:a')).cards[0].termRichText, 'edited by other device');
});

test('first write acknowledgement arriving after A relogs in and makes a newer edit keeps the newer edit queued and sends it', async () => {
  const firstEntered = deferred();
  const firstGate = deferred();
  const secondEntered = deferred();
  const secondGate = deferred();
  let batchCount = 0;
  const { h, auth, collections, writes, storage } = createMultiAccountCloudHarness(async entries => {
    if (!entries.some(entry => entry.id === 'c1')) return;
    batchCount++;
    if (batchCount === 1) {
      firstEntered.resolve();
      await firstGate.promise;
    } else {
      secondEntered.resolve();
      await secondGate.promise;
    }
  });
  h.store.getState().setUser({ uid: 'a' });
  await h.store.getState().updateCard('c1', { termRichText: 'first edit' });
  const sync1 = h.store.getState().flushPendingSync();
  await firstEntered.promise;

  auth.currentUser = null;
  h.store.getState().setUser(null);
  auth.currentUser = { uid: 'a' };
  h.store.getState().setUser({ uid: 'a' });
  h.store.getState().initCloudSync();
  await h.store.getState().updateCard('c1', { termRichText: 'second edit' });

  firstGate.resolve();
  await sync1;
  await secondEntered.promise;

  const cardWrites = () => writes.filter(write => write.id === 'c1');
  const firstWriteVersion = cardWrites()[0].data.contentVersion;
  assert.equal(cardWrites()[0].data.termRichText, 'first edit');
  assert.ok(h.store.getState().pendingSync.cardIds.includes('c1'));
  assert.equal(h.store.getState().cards.find(c => c.id === 'c1').termRichText, 'second edit');
  assert.equal(h.store.getState().cards.find(c => c.id === 'c1').contentVersion, firstWriteVersion);
  const durableMid = JSON.parse(storage.get('flashcards_account_v1:user:a'));
  assert.deepEqual(durableMid.pendingSync.cardIds, ['c1']);
  assert.equal(durableMid.pendingVersions['cards:c1'], 2);

  secondGate.resolve();
  await h.store.getState().flushPendingSync();

  assert.equal(batchCount, 2);
  assert.equal(collections.flashcard_cards.get('c1').termRichText, 'second edit');
  assert.equal(cardWrites()[1].data.baseContentVersion, firstWriteVersion);
  assert.equal(h.store.getState().pendingSync.cardIds.length, 0);
  assert.deepEqual(JSON.parse(storage.get('flashcards_account_v1:user:a')).pendingSync.cardIds, []);
  assert.equal(h.store.getState().syncStatus, 'synced');
});

test('failed write after logout leaves the original account queue intact', async () => {
  const entered = deferred();
  const gate = deferred();
  const { h, auth, storage } = createMultiAccountCloudHarness(async () => {
    entered.resolve();
    await gate.promise;
    throw Object.assign(Error('network failure'), { code: 'unavailable' });
  });
  h.store.getState().setUser({ uid: 'a' });
  await h.store.getState().updateCard('c1', { termRichText: 'failed edit' });
  const syncA = h.store.getState().flushPendingSync();
  await entered.promise;

  auth.currentUser = null;
  h.store.getState().setUser(null);
  auth.currentUser = { uid: 'b' };
  h.store.getState().setUser({ uid: 'b' });

  gate.resolve();
  await syncA;

  const durableA = JSON.parse(storage.get('flashcards_account_v1:user:a'));
  assert.deepEqual(durableA.pendingSync.cardIds, ['c1']);
  assert.equal(h.store.getState().syncStatus, 'offline');
});
