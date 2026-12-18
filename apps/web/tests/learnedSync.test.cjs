const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHarness, seed } = require('./support.cjs');
const { DELETE_FIELD, firestoreFixture, registerLearnedSyncTests, seedData } = require('../../../tests/learned-sync-fixture.cjs');
const { registerSetDeleteTests } = require('../../../tests/set-delete-sync-regressions.cjs');
const { registerAccountPullTests } = require('../../../tests/account-pull-regressions.cjs');

function fixture({ legacy = false, cachedImage = false, existingSet = false, legacySet = false,
  snapshot: custom, server: customServer } = {}) {
  const data = seedData(existingSet);
  const server = customServer ?? firestoreFixture(data);
  const snapshot = custom ?? { ...seed.snapshot(), ...data };
  if (legacy) {
    snapshot.cards[2].termRichText = '<p>legacy queued edit</p>';
    snapshot.pendingSync = { ...snapshot.pendingSync, cardIds: ['c3'] };
    snapshot.pendingVersions = { 'cards:c3': 1 };
    snapshot.mutationRevision = 1;
  }
  if (legacySet) {
    snapshot.pendingSync = { ...snapshot.pendingSync, setIds: ['s2'] };
    snapshot.pendingVersions = { 'sets:s2': 1 };
    snapshot.mutationRevision = 1;
  }
  if (cachedImage) snapshot.cards[0].frontImageUrl = 'data:image/webp;base64,YWJj';
  const key = 'flashcards_account_v1:user:a';
  const storage = new Map([[key, JSON.stringify(snapshot)]]);
  const overrides = {
    [path.resolve(__dirname, '../src/services/flashcardService.ts')]: null,
    [path.resolve(__dirname, '../src/lib/firebase.ts')]: {
      db: {}, auth: { currentUser: { uid: 'a' } }, isFirebaseConfigured: true,
    },
    [path.resolve(__dirname, '../src/services/storageService.ts')]: {
      uploadDataImage: async () => { throw Error('unexpected image upload'); },
      extractAllFirebaseImageUrlsFromCard: () => [],
    },
    'firebase/firestore': server.sdk,
  };
  let h;
  const reload = () => {
    h = createHarness({}, storage, overrides);
    h.context.Date = Date;
    h.navigator.onLine = false;
    h.store.getState().setUser({ uid: 'a' });
  };
  reload();
  return {
    server, reload,
    createSet: async () => {
      const setId = await h.store.getState().addSet({ title: 'offline set' }, [seed.card, seed.card]);
      return { setId, cardIds: h.store.getState().cards.filter(card => card.setId === setId).map(card => card.id) };
    },
    renameSet: (id, title) => h.store.getState().updateSet(id, { title }),
    deleteSet: id => h.store.getState().deleteSet(id),
    queued: token => {
      const { pendingSync } = JSON.parse(storage.get(key));
      const [kind, id] = token.split(':');
      const [upserts, deletes] = kind === 'sets' ? ['setIds', 'deletedSetIds'] : ['cardIds', 'deletedCardIds'];
      const deleted = pendingSync[deletes].includes(id);
      if (deleted || pendingSync[upserts].includes(id)) return { state: pendingSync.writeStates?.[token], deleted };
    },
    rate: (id, correct) => h.store.getState().recordReview(id, { kind: 'choice', correct }),
    resetProgress: setId => h.store.getState().resetSetProgress(setId),
    edit: (id, termRichText) => h.store.getState().updateCard(id, { termRichText }),
    editInSet: (id, termRichText) => {
      const state = h.store.getState();
      return state.saveSetWithCards('s1', { title: 'set' },
        state.cards.map(card => card.id === id ? { ...card, termRichText } : card));
    },
    create: (termRichText) => h.store.getState().addCard({ setId: 's1', termRichText, definitionRichText: '' }),
    connect: () => {
      h.navigator.onLine = true;
      return h.store.getState().initCloudSync();
    },
    flush: () => {
      h.navigator.onLine = true;
      return h.store.getState().flushPendingSync();
    },
    pending: (id) => h.store.getState().pendingSync.cardIds.includes(id),
    status: () => h.store.getState().syncStatus,
    error: () => h.store.getState().syncError,
    lastSyncedAt: () => h.store.getState().lastSyncedAt,
    durable: () => JSON.parse(storage.get(key)),
    cards: () => h.store.getState().cards,
  };
}

registerLearnedSyncTests(fixture, { memory: true });
registerAccountPullTests(fixture);
registerSetDeleteTests(fixture);

test('web progress-only sync refreshes stale cached data images without uploading the old card', async () => {
  const h = fixture({ cachedImage: true });
  h.server.cards.set('c1', { ...h.server.cards.get('c1'), termRichText: '<p>server edit</p>' });
  await h.rate('c1', true);
  await h.flush();
  assert.equal(h.status(), 'synced');
  assert.equal(h.pending('c1'), false);
  assert.equal(h.cards().find(card => card.id === 'c1').frontImageUrl, undefined);
  assert.equal(h.cards().find(card => card.id === 'c1').termRichText, '<p>server edit</p>');
  assert.deepEqual(h.server.writes.map(write => write.kind), ['update']);
});

test('resetting progress deletes the stored score instead of writing null', async () => {
  const h = fixture();
  await h.rate('c1', true);
  await h.connect();
  assert.equal(h.server.cards.get('c1').memory.reps, 1);
  await h.resetProgress('s1');
  await h.flush();
  const writes = h.server.writes.filter(write => write.id === 'c1');
  assert.deepEqual(writes.map(write => write.kind), ['update', 'update']);
  assert.deepEqual(writes[1].data, { memory: DELETE_FIELD, familiarity: DELETE_FIELD, familiarityAt: DELETE_FIELD, learned: DELETE_FIELD });
  for (const field of ['familiarity', 'familiarityAt', 'learned']) assert.equal(field in h.server.cards.get('c1'), false, field);
  assert.equal(h.status(), 'synced');
});

test('reset progress deletes server memory', async () => {
  const h = fixture();
  await h.rate('c1', true);
  await h.connect();
  assert.equal(h.server.cards.get('c1').memory.reps, 1);
  await h.resetProgress('s1');
  await h.flush();
  const writes = h.server.writes.filter(write => write.id === 'c1');
  assert.deepEqual(writes[1].data, { memory: DELETE_FIELD, familiarity: DELETE_FIELD,
    familiarityAt: DELETE_FIELD, learned: DELETE_FIELD });
  assert.equal('memory' in h.server.cards.get('c1'), false);
});

test('reset with a content edit deletes server memory', async () => {
  const h = fixture();
  await h.rate('c1', true);
  await h.connect();
  assert.equal(h.server.cards.get('c1').memory.reps, 1);
  await h.resetProgress('s1');
  await h.edit('c1', '<p>edited after reset</p>');
  await h.flush();
  const last = h.server.writes.filter(write => write.id === 'c1').at(-1);
  assert.equal(last.kind, 'set');
  assert.equal(last.data.memory, DELETE_FIELD);
  assert.equal(last.data.familiarity, DELETE_FIELD);
  assert.equal('memory' in h.server.cards.get('c1'), false);
  assert.equal(h.server.cards.get('c1').termRichText, '<p>edited after reset</p>');
});

test('progress write sends memory only', async () => {
  const h = fixture();
  await h.rate('c1', true);
  await h.connect();
  const [write] = h.server.writes.filter(item => item.id === 'c1');
  assert.equal(write.kind, 'update');
  assert.deepEqual(Object.keys(write.data), ['memory']);
  assert.deepEqual(write.data.memory, h.cards().find(card => card.id === 'c1').memory);
  assert.equal(write.data.memory.reps, 1);
});

test('queued legacy progress still sends familiarity', async () => {
  // Queued before the update: a card with a score and no memory, written progress-only.
  const data = seedData();
  const server = firestoreFixture(data);
  const snapshot = { ...seed.snapshot(), ...data };
  snapshot.cards[0] = { ...snapshot.cards[0], familiarity: 40, familiarityAt: 5 };
  delete snapshot.cards[0].learned;
  snapshot.pendingSync = { ...snapshot.pendingSync, cardIds: ['c1'], learnedOnlyCardIds: ['c1'],
    writeStates: { 'cards:c1': 'existing' } };
  snapshot.pendingVersions = { 'cards:c1': 1 };
  snapshot.mutationRevision = 1;
  const h = fixture({ snapshot, server });
  await h.connect();
  const writes = h.server.writes.filter(write => write.id === 'c1');
  assert.deepEqual(writes.map(write => write.kind), ['update']);
  assert.deepEqual(writes[0].data, { familiarity: 40, familiarityAt: 5, learned: DELETE_FIELD });
  assert.equal('memory' in writes[0].data, false);
  assert.equal(h.status(), 'synced');
  assert.equal(h.pending('c1'), false);
});

test('content write keeps remote memory', async () => {
  const h = fixture();
  const remote = { stability: 30, difficulty: 4, due: 9e12, lastReview: 7, reps: 5, lapses: 1 };
  h.server.cards.set('c1', { ...h.server.cards.get('c1'), memory: remote });
  h.server.cards.set('c2', { ...h.server.cards.get('c2'), memory: remote });
  await h.edit('c1', '<p>typo fixed</p>');
  await h.rate('c2', true);
  await h.edit('c2', '<p>typo fixed too</p>');
  await h.flush();
  const unchanged = h.server.writes.filter(write => write.id === 'c1');
  assert.deepEqual(unchanged.map(write => write.kind), ['set']);
  assert.equal('memory' in unchanged[0].data, false);
  assert.deepEqual(h.server.cards.get('c1').memory, remote);
  // A card this device answered does carry its memory.
  const answered = h.server.writes.filter(write => write.id === 'c2' && write.kind === 'set');
  assert.equal(answered.length, 1);
  assert.equal(answered[0].data.memory.reps, 1);
});

test('pending count includes each write or delete once across queue versions', () => {
  const h = createHarness();
  const { countPending } = h.load(path.join(h.root, 'store/syncQueue.ts'));
  const legacy = { ...seed.snapshot().pendingSync, cardIds: ['c1'], deletedSetIds: ['s2'] };
  assert.equal(countPending(legacy), 2);
  assert.equal(countPending({ ...legacy, learnedOnlyCardIds: ['c1'], writeStates: { 'cards:c1': 'existing' } }), 2);
});

test('a legacy-only card from the server is not queued after load', async () => {
  const h = fixture();
  h.server.cards.set('c1', { ...h.server.cards.get('c1'), familiarity: 80, familiarityAt: 1 });
  await h.connect();
  const card = h.cards().find(item => item.id === 'c1');
  assert.equal(card.familiarity, 80);
  assert.equal('memory' in card, false);
  assert.equal(h.pending('c1'), false);
  assert.deepEqual(h.server.writes, []);
});

test('a broken memory from the server is dropped and the card falls back to its legacy score', async () => {
  const h = fixture();
  h.server.cards.set('c1', { ...h.server.cards.get('c1'), familiarity: 60, familiarityAt: 2,
    memory: { stability: -4, difficulty: 5, due: 1, lastReview: 1, reps: 1, lapses: 0 } });
  h.server.cards.set('c2', { ...h.server.cards.get('c2'), memory: { stability: 2 } });
  await h.connect();
  assert.equal(h.status(), 'synced');
  const [c1, c2] = h.cards();
  assert.equal('memory' in c1, false);
  assert.equal(c1.familiarity, 60);
  assert.equal('memory' in c2, false);
  assert.equal(h.pending('c1'), false);
});
