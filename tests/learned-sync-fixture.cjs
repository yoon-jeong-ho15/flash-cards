const { test } = require('node:test');
const assert = require('node:assert/strict');

// Stands in for Firestore's deleteField(): writes remove a key set to it.
const DELETE_FIELD = Symbol('deleteField');
const applyFields = (item, data) => {
  const next = { ...item };
  for (const [key, value] of Object.entries(data)) {
    if (value === DELETE_FIELD) delete next[key];
    else next[key] = value;
  }
  return next;
};
// One correct four-choice answer on an unrated card that lists items: 0.2 × 80.
const FIRST_RATING = 16;

// Web records FSRS memory; mobile still records the 0-100 score until its own update.
let MEMORY = false;
const PROGRESS_KEYS = ['memory', 'familiarity', 'familiarityAt', 'learned'];
// Plain copies: web memory objects may come from another realm.
const progressOf = card => MEMORY ? { memory: card.memory && { ...card.memory } }
  : { familiarity: card.familiarity, familiarityAt: card.familiarityAt };
// What another device may have stored on the server (at: when it answered).
const otherDevice = at => MEMORY
  ? { memory: { stability: 9, difficulty: 5, due: at + 9 * 86400000, lastReview: at, reps: 4, lapses: 0 } }
  : { familiarity: 45, familiarityAt: at };

function assertRated(card, answers = 1) {
  if (MEMORY) {
    assert.equal(card.memory.reps, answers);
    assert.equal(Number.isInteger(card.memory.lastReview), true);
    // The retired score fields are never written; a seeded `learned` flag is left alone.
    for (const field of ['familiarity', 'familiarityAt']) assert.equal(field in card, false, field);
    return;
  }
  assert.equal(card.familiarity, answers === 1 ? FIRST_RATING : 29);
  assert.ok(Number.isInteger(card.familiarityAt));
  assert.equal('learned' in card, false);
}

function assertProgressWrite(data) {
  if (MEMORY) {
    assert.deepEqual(Object.keys(data), ['memory']);
    assert.equal(data.memory.reps, 1);
    return;
  }
  assert.ok(Number.isInteger(data.familiarityAt));
  assert.deepEqual(data, { familiarity: FIRST_RATING, familiarityAt: data.familiarityAt, learned: DELETE_FIELD });
}

// A full (content) write that carries this device's progress.
function assertFullWriteCarries(data, card) {
  if (MEMORY) {
    assert.deepEqual({ ...data.memory }, { ...(card ? card.memory : data.memory) });
    assert.equal(data.memory.reps >= 1, true);
    for (const field of ['familiarity', 'familiarityAt', 'learned']) assert.equal(field in data, false, field);
    return;
  }
  assert.equal(data.familiarity, card ? card.familiarity : FIRST_RATING);
  assert.ok(Number.isInteger(data.familiarityAt));
  if (card) assert.equal(data.familiarityAt, card.familiarityAt);
  assert.equal(data.learned, DELETE_FIELD);
}

function seedData(existingSet = false) {
  const data = {
    folders: [{ id: 'f1', userId: 'a', title: 'folder', createdAt: 1 }],
    sets: [{ id: 's1', userId: 'a', folderId: 'f1', title: 'set', createdAt: 1, updatedAt: 1 }],
    cards: ['c1', 'c2', 'c3'].map((id, order) => ({
      id, order, userId: 'a', setId: 's1', termRichText: '<p>original</p>',
      definitionRichText: '<p>answer</p>', learned: false,
    })),
  };
  if (existingSet) {
    data.sets.push({ ...data.sets[0], id: 's2', title: 'another set' });
    data.cards.push({ ...data.cards[0], id: 's2-card', setId: 's2' });
  }
  return data;
}

function firestoreFixture(data) {
  const documents = Object.fromEntries(Object.entries(data).map(([kind, items]) => [
    `flashcard_${kind}`, new Map(items.map(item => [item.id, { ...item }])),
  ]));
  documents.flashcard_today = new Map();
  documents.flashcard_study_log = new Map();
  const cards = documents.flashcard_cards;
  const writes = [];
  const denied = new Set();
  const missingCode = new Map();
  const server = {
    cards, sets: documents.flashcard_sets, today: documents.flashcard_today, denyToday: false,
    studyLog: documents.flashcard_study_log, denyStudyLog: false, writes, denied, missingCode,
    beforeUpdate: async () => {}, beforeBatch: async () => {},
    serverReads: [], cacheReads: [], beforeRead: async () => {},
    clearCollections: () => Object.values(documents).forEach(items => items.clear()),
  };
  const read = async ({ name, filters }) => {
    assert.ok(filters.some(filter => filter.field === 'userId' && filter.value === 'a'));
    server.serverReads.push(name);
    await server.beforeRead(name);
    const docs = Array.from(documents[name], ([id, data]) => ({ id, data }))
      .filter(({ id, data }) => filters.every(({ field, value }) => (field === '__name__' ? id : data[field]) === value))
      .map(({ id, data }) => ({ id, data: () => data }));
    return { docs, empty: docs.length === 0 };
  };

  server.sdk = {
    doc: (_db, name, id) => ({ name, id }),
    collection: (_db, name) => name,
    documentId: () => '__name__',
    where: (field, operator, value) => {
      assert.equal(operator, '==');
      return { field, value };
    },
    query: (name, ...filters) => ({ name, filters }),
    getDocs: async ({ name }) => {
      server.cacheReads.push(name);
      return { docs: [], empty: true, metadata: { fromCache: true } };
    },
    getDocsFromServer: read,
    deleteField: () => DELETE_FIELD,
    // Only today's lists and study logs use transactions; each runs alone, as Firestore guarantees.
    runTransaction: async (_db, update) => {
      const sets = [];
      const result = await update({
        get: async ({ name, id }) => {
          const isDenied = name === 'flashcard_today' ? server.denyToday : server.denyStudyLog;
          if (isDenied) throw Object.assign(Error('missing rules'), { code: 'permission-denied' });
          return { data: () => documents[name].get(id) };
        },
        set: ({ name, id }, data) => sets.push([name, id, { ...data }]),
      });
      for (const [name, id, data] of sets) documents[name].set(id, data);
      return result;
    },
    updateDoc: async ({ name, id }, data) => {
      writes.push({ kind: 'update', name, id, data: { ...data } });
      await server.beforeUpdate(id);
      const item = documents[name].get(id);
      if (!item || denied.has(id)) {
        throw Object.assign(Error('update denied'), { code: missingCode.get(id) || 'permission-denied' });
      }
      documents[name].set(id, applyFields(item, data));
    },
    deleteDoc: async ({ name, id }) => {
      writes.push({ kind: 'delete', name, id });
      if (documents[name].get(id)?.userId !== 'a' || denied.has(id)) {
        throw Object.assign(Error('delete denied'), { code: 'permission-denied' });
      }
      documents[name].delete(id);
    },
    writeBatch: () => {
      const entries = [];
      return {
        set: ({ name, id }, data) => entries.push({ kind: 'set', name, id, data: { ...data } }),
        delete: ({ name, id }) => entries.push({ kind: 'delete', name, id }),
        commit: async () => {
          await server.beforeBatch(entries);
          for (const entry of entries) {
            writes.push(entry);
            const { kind, name, id, data } = entry;
            if (kind === 'delete') documents[name].delete(id);
            else documents[name].set(id, applyFields(documents[name].get(id), data));
          }
        },
      };
    },
  };
  return server;
}

function registerLearnedSyncTests(fixture, options = {}) {
  MEMORY = Boolean(options.memory);
  test('partial failure and restart retry only unacknowledged writes', async () => {
    const h = await fixture();
    await h.edit('c1', 'first edit');
    await h.rate('c2', true);
    await h.rate('c3', true);
    h.server.denied.add('c3');
    await h.connect();
    assert.equal(h.status(), 'error');
    assert.equal(h.pending('c1'), false);
    assert.equal(h.pending('c2'), false);
    assert.equal(h.pending('c3'), true);
    h.server.cards.get('c1').termRichText = 'later edit on another device';
    Object.assign(h.server.cards.get('c2'), otherDevice(50));
    h.server.denied.clear();
    await h.reload();
    await h.connect();
    assert.equal(h.status(), 'synced');
    assert.equal(h.server.cards.get('c1').termRichText, 'later edit on another device');
    assert.deepEqual(progressOf(h.server.cards.get('c2')), progressOf(otherDevice(50)));
    assertRated(h.server.cards.get('c3'));
  });

  test('retry reads the queue after late acknowledgements and preserves settled siblings', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const h = await fixture();
    let entered, release;
    const started = new Promise(resolve => { entered = resolve; });
    const waiting = new Promise(resolve => { release = resolve; });
    h.server.beforeUpdate = async id => {
      if (id === 'c2') { entered(); await waiting; }
    };
    await h.rate('c1', true);
    await h.rate('c2', true);
    const first = h.connect();
    await Promise.race([started, first]);
    await new Promise(resolve => setImmediate(resolve));
    try {
      assert.equal(h.pending('c1'), false);
      t.mock.timers.tick(20_000);
      await first;
      assert.equal(h.status(), 'error');
      const retry = h.connect();
      await new Promise(resolve => setImmediate(resolve));
      release();
      await retry;
      assert.equal(h.status(), 'synced');
      assert.deepEqual(h.server.writes.map(write => write.id), ['c1', 'c2']);
    } finally { release(); }
  });

  test('a push-only rating removes a remotely deleted card from durable storage', async () => {
    const h = await fixture();
    await h.connect();
    h.server.cards.delete('c1');
    await h.rate('c1', true);
    await h.flush();
    assert.equal(h.cards().some(card => card.id === 'c1'), false);
    assert.equal(h.pending('c1'), false);
    await h.reload();
    assert.equal(h.cards().some(card => card.id === 'c1'), false);
  });

  test('a concurrent text edit to a remotely deleted card survives under a fresh ID', async () => {
    const h = await fixture();
    let release, entered;
    const waiting = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    h.server.cards.delete('c1');
    h.server.beforeUpdate = async () => { entered(); await waiting; };
    await h.rate('c1', true);
    const syncing = h.connect();
    try {
      await Promise.race([started, syncing]);
      await h.edit('c1', 'keep this concurrent edit');
    } finally { release(); }
    await syncing;
    assert.equal(h.server.cards.has('c1'), false);
    assert.equal(h.cards().some(card => card.id === 'c1'), false);
    const copies = [...h.server.cards.values()].filter(card => card.termRichText === 'keep this concurrent edit');
    assert.equal(copies.length, 1);
    assert.equal(copies[0].setId, 's1');
  });

  test('offline ratings preserve another device’s card edits and never recreate deleted cards', async () => {
    const h = await fixture();
    const corrected = { termRichText: '<p>corrected elsewhere</p>', definitionRichText: '<p>new answer</p>',
      frontImageUrl: 'https://example.com/new.png', order: 7 };
    h.server.cards.set('c1', { ...h.server.cards.get('c1'), ...corrected });
    h.server.cards.delete('c2');
    h.server.cards.delete('c3');
    h.server.missingCode.set('c3', 'not-found');
    for (const id of ['c1', 'c2', 'c3']) await h.rate(id, true);
    await h.reload();
    await h.connect();

    const { learned, ...seedFields } = seedData().cards[0];
    const seedCard = MEMORY ? { ...seedFields, learned } : seedFields;
    const saved = h.server.cards.get('c1');
    assertRated(saved);
    assert.deepEqual(JSON.parse(JSON.stringify(saved)), JSON.parse(JSON.stringify({ ...seedCard, ...corrected, ...progressOf(saved) })));
    assert.equal(h.cards().find(card => card.id === 'c1').termRichText, corrected.termRichText);
    assert.equal(h.server.cards.has('c2'), false);
    assert.equal(h.server.cards.has('c3'), false);
    assert.deepEqual(h.cards().map(card => card.id).join(','), 'c1');
    assert.equal(h.status(), 'synced');
    assert.equal(h.pending('c1'), false);
    assert.deepEqual(h.server.writes.map(({ kind, id }) => ({ kind, id })), [
      { kind: 'update', id: 'c1' },
      { kind: 'update', id: 'c2' },
      { kind: 'update', id: 'c3' },
    ]);
    for (const write of h.server.writes) assertProgressWrite(write.data);
  });

  test('new cards, pending body edits in either order, and legacy operations retain full writes', async () => {
    const h = await fixture({ legacy: true });
    const id = await h.create('<p>new card</p>');
    await h.rate(id, true);
    await h.edit('c1', '<p>edit before rating</p>');
    await h.rate('c1', true);
    await h.rate('c2', true);
    await h.edit('c2', '<p>edit after rating</p>');
    await h.rate('c3', true);
    await h.reload();
    await h.connect();

    for (const [cardId, body] of [[id, '<p>new card</p>'], ['c1', '<p>edit before rating</p>'],
      ['c2', '<p>edit after rating</p>'], ['c3', '<p>legacy queued edit</p>']]) {
      assert.equal(h.server.cards.get(cardId).termRichText, body);
      assertRated(h.server.cards.get(cardId));
      assert.equal(h.pending(cardId), false);
      assert.equal(h.server.writes.find(write => write.id === cardId).kind, 'set');
    }
  });

  test('acknowledging an in-flight progress update leaves a newer body edit queued', async () => {
    const h = await fixture();
    let release, entered;
    const wait = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    h.server.beforeUpdate = async () => { entered(); await wait; };
    await h.rate('c1', true);
    const sync = h.connect();
    await Promise.race([started, sync]);
    try {
      assertProgressWrite(h.server.writes[0]?.data);
      await h.edit('c1', '<p>newer local edit</p>');
      assert.equal(h.pending('c1'), true);
    } finally { release(); }
    await sync;

    const changes = h.server.writes.filter(write => write.id === 'c1');
    assert.deepEqual(changes.map(write => write.kind), ['update', 'set']);
    assert.equal(h.server.cards.get('c1').termRichText, '<p>newer local edit</p>');
    assertRated(h.server.cards.get('c1'));
    assert.equal(h.pending('c1'), false);
  });

  test('an update denied for a card still owned by the account remains queued', async () => {
    const h = await fixture();
    h.server.denied.add('c1');
    await h.rate('c1', true);
    await h.connect();
    assert.equal(h.status(), 'error');
    assert.equal(h.pending('c1'), true);
    assert.deepEqual(progressOf(h.server.cards.get('c1')), progressOf({}));

    h.server.denied.clear();
    await h.connect();
    assert.equal(h.status(), 'synced');
    assert.equal(h.pending('c1'), false);
    assertRated(h.server.cards.get('c1'));
  });

  test('saving another card in the set does not turn a rating into a full write', async () => {
    const h = await fixture();
    await h.rate('c1', true);
    h.server.cards.set('c1', { ...h.server.cards.get('c1'), termRichText: '<p>remote edit</p>' });
    await h.editInSet('c2', '<p>local edit</p>');
    await h.connect();

    assert.equal(h.server.cards.get('c1').termRichText, '<p>remote edit</p>');
    assertRated(h.server.cards.get('c1'));
    assert.equal(h.server.cards.get('c2').termRichText, '<p>local edit</p>');
    assert.deepEqual(h.server.writes.filter(write => write.name === 'flashcard_cards').map(
      ({ id, kind }) => [id, kind],
    ), [['c2', 'set'], ['c1', 'update']]);
  });

  test('rating during a body write promotes the follow-up to progress-only without overwriting later remote body edits', async () => {
    const h = await fixture();
    let releaseBatch, enteredBatch, releaseUpdate, enteredUpdate;
    const waitBatch = new Promise(resolve => { releaseBatch = resolve; });
    const batchStarted = new Promise(resolve => { enteredBatch = resolve; });
    const waitUpdate = new Promise(resolve => { releaseUpdate = resolve; });
    const updateStarted = new Promise(resolve => { enteredUpdate = resolve; });
    h.server.beforeBatch = async entries => {
      if (entries.some(entry => entry.id === 'c1')) {
        enteredBatch();
        await waitBatch;
      }
    };
    h.server.beforeUpdate = async id => {
      if (id === 'c1') {
        enteredUpdate();
        await waitUpdate;
      }
    };
    await h.edit('c1', '<p>local body</p>');
    const sync = h.connect();
    await Promise.race([batchStarted, sync]);
    try {
      await h.rate('c1', true);
    } finally {
      releaseBatch();
    }
    await Promise.race([updateStarted, sync]);
    try {
      // Simulate another device modifying the body right after the first write succeeded.
      assert.equal(h.server.cards.get('c1').termRichText, '<p>local body</p>');
      h.server.cards.set('c1', {
        ...h.server.cards.get('c1'),
        termRichText: '<p>other device latest body</p>',
        contentVersion: 'other-device-v2',
      });
    } finally {
      releaseUpdate();
    }
    await sync;

    const cardWrites = h.server.writes.filter(write => write.id === 'c1');
    assert.deepEqual(cardWrites.map(write => write.kind), ['set', 'update']);
    assertProgressWrite(cardWrites[1].data);
    for (const field of ['termRichText', 'definitionRichText', 'frontImageUrl', 'backImageUrl', 'imageUrl', 'order', 'contentVersion', 'baseContentVersion']) {
      assert.equal(field in cardWrites[1].data, false);
    }
    assert.equal(h.server.cards.get('c1').termRichText, '<p>other device latest body</p>');
    assertRated(h.server.cards.get('c1'));
    assert.equal(h.pending('c1'), false);
    assert.equal(h.status(), 'synced');
  });

  test('failed or uncertain body write followed by a rating preserves both unconfirmed body and score across restart', async () => {
    const h = await fixture();
    let release, entered;
    const wait = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    h.server.beforeBatch = async entries => {
      if (entries.some(entry => entry.id === 'c1')) {
        entered();
        await wait;
        throw Object.assign(Error('network failure'), { code: 'unavailable' });
      }
    };
    await h.edit('c1', '<p>unconfirmed body</p>');
    const sync = h.connect();
    await Promise.race([started, sync]);
    try {
      await h.rate('c1', true);
    } finally {
      release();
    }
    await sync;
    assert.equal(h.status(), 'error');
    assert.equal(h.pending('c1'), true);

    await h.reload();
    assert.equal(h.pending('c1'), true);
    h.server.beforeBatch = async () => {};
    await h.connect();

    const cardWrites = h.server.writes.filter(write => write.id === 'c1');
    assert.deepEqual(cardWrites.map(write => write.kind), ['set']);
    assert.equal(h.server.cards.get('c1').termRichText, '<p>unconfirmed body</p>');
    assertRated(h.server.cards.get('c1'));
    assert.equal(h.pending('c1'), false);
  });

  test('new body edit after sending the first request is not cleared or downgraded by the first ack', async () => {
    const h = await fixture();
    let release, entered;
    const wait = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    let batchCount = 0;
    h.server.beforeBatch = async entries => {
      if (entries.some(entry => entry.id === 'c1') && ++batchCount === 1) {
        entered();
        await wait;
      }
    };
    await h.edit('c1', '<p>body v1</p>');
    const sync = h.connect();
    await Promise.race([started, sync]);
    try {
      await h.rate('c1', true);
      await h.edit('c1', '<p>body v2</p>');
    } finally {
      release();
    }
    await sync;

    const cardWrites = h.server.writes.filter(write => write.id === 'c1');
    assert.deepEqual(cardWrites.map(write => write.kind), ['set', 'set']);
    assert.equal(cardWrites[0].data.termRichText, '<p>body v1</p>');
    assert.equal(cardWrites[1].data.termRichText, '<p>body v2</p>');
    assertFullWriteCarries(cardWrites[1].data);
    assert.equal(h.server.cards.get('c1').termRichText, '<p>body v2</p>');
    assertRated(h.server.cards.get('c1'));
    assert.equal(h.pending('c1'), false);
  });

  test('legacy queued body write and newly created card promote follow-up ratings and survive restart', async () => {
    const h = await fixture({ legacy: true });
    let releaseLegacy, enteredLegacy;
    const waitLegacy = new Promise(resolve => { releaseLegacy = resolve; });
    const legacyStarted = new Promise(resolve => { enteredLegacy = resolve; });
    h.server.beforeBatch = async entries => {
      if (entries.some(entry => entry.id === 'c3')) {
        enteredLegacy();
        await waitLegacy;
      }
    };
    const syncLegacy = h.connect();
    await Promise.race([legacyStarted, syncLegacy]);
    try {
      await h.rate('c3', true);
    } finally {
      releaseLegacy();
    }
    await syncLegacy;

    const c3Writes = h.server.writes.filter(write => write.id === 'c3');
    assert.deepEqual(c3Writes.map(write => write.kind), ['set', 'update']);
    assertProgressWrite(c3Writes[1].data);
    assert.equal(h.server.cards.get('c3').termRichText, '<p>legacy queued edit</p>');
    assertRated(h.server.cards.get('c3'));

    // Also verify a newly created card (writeState: attempted -> existing) followed by a rating + restart.
    const newId = await h.create('<p>brand new card</p>');
    let releaseNew, enteredNew;
    const waitNew = new Promise(resolve => { releaseNew = resolve; });
    const newStarted = new Promise(resolve => { enteredNew = resolve; });
    h.server.beforeBatch = async entries => {
      if (entries.some(entry => entry.id === newId)) {
        enteredNew();
        await waitNew;
      }
    };
    h.server.beforeUpdate = async id => {
      if (id === newId) throw Object.assign(Error('offline before progress update'), { code: 'unavailable' });
    };
    const syncNew = h.flush();
    await Promise.race([newStarted, syncNew]);
    try {
      await h.rate(newId, true);
    } finally {
      releaseNew();
    }
    await syncNew;
    assert.equal(h.status(), 'error');
    assert.deepEqual(h.queued(`cards:${newId}`), { state: 'existing', deleted: false });

    await h.reload();
    h.server.beforeBatch = async () => {};
    h.server.beforeUpdate = async () => {};
    h.server.cards.set(newId, { ...h.server.cards.get(newId), termRichText: '<p>edited remotely after create</p>' });
    await h.connect();

    const newCardWrites = h.server.writes.filter(write => write.id === newId);
    assert.deepEqual(newCardWrites.map(write => write.kind), ['set', 'update', 'update']);
    assertProgressWrite(newCardWrites[2].data);
    assert.equal(h.server.cards.get(newId).termRichText, '<p>edited remotely after create</p>');
    assertRated(h.server.cards.get(newId));
    assert.equal(h.pending(newId), false);
  });

  test('a progress change then a text edit offline sends one full write carrying both', async () => {
    const h = await fixture();
    await h.rate('c1', true);
    await h.edit('c1', '<p>offline edit</p>');
    await h.rate('c2', true);
    await h.reload();
    await h.connect();

    const [c1Write, ...laterC1Writes] = h.server.writes.filter(write => write.id === 'c1');
    assert.equal(c1Write.kind, 'set');
    assert.deepEqual(laterC1Writes, []);
    assert.equal(c1Write.data.termRichText, '<p>offline edit</p>');
    assertFullWriteCarries(c1Write.data);
    assert.equal(h.server.cards.get('c1').termRichText, '<p>offline edit</p>');
    assertRated(h.server.cards.get('c1'));
    // A score-only change never advances the content version.
    const c2Writes = h.server.writes.filter(write => write.id === 'c2');
    assert.deepEqual(c2Writes.map(write => write.kind), ['update']);
    assertProgressWrite(c2Writes[0].data);
    assert.equal(h.pending('c1'), false);
    assert.equal(h.pending('c2'), false);
    assert.equal(h.status(), 'synced');
  });

  test('a full write of an unrated card leaves the score fields out instead of deleting them', async () => {
    const h = await fixture();
    // Another device rated the card, and the server still has a legacy flag on c2.
    h.server.cards.set('c1', { ...h.server.cards.get('c1'), ...otherDevice(3) });
    h.server.cards.set('c2', { ...h.server.cards.get('c2'), learned: true });
    await h.edit('c1', '<p>edited while unrated here</p>');
    await h.edit('c2', '<p>edited legacy card</p>');
    await h.connect();

    for (const id of ['c1', 'c2']) {
      const writes = h.server.writes.filter(write => write.id === id);
      assert.deepEqual(writes.map(write => write.kind), ['set']);
      for (const field of PROGRESS_KEYS) {
        assert.equal(field in writes[0].data, false, `${id} ${field}`);
      }
    }
    assert.equal(h.server.cards.get('c1').termRichText, '<p>edited while unrated here</p>');
    assert.deepEqual(progressOf(h.server.cards.get('c1')), progressOf(otherDevice(3)));
    assert.equal(h.server.cards.get('c2').learned, true);
    // The pull after the write applies the remote progress locally.
    assert.deepEqual(progressOf(h.cards().find(card => card.id === 'c1')), progressOf(otherDevice(3)));
    assert.equal(h.cards().find(card => card.id === 'c2').familiarity, 75);
  });

  test('a content edit keeps a score recorded on another device after this device already synced its own', async () => {
    const h = await fixture();
    await h.rate('c1', true);
    await h.connect();
    assertRated(h.server.cards.get('c1'));
    // Another device answers later; this device still holds its own, older score.
    h.server.cards.set('c1', { ...h.server.cards.get('c1'), ...otherDevice(99) });
    await h.edit('c1', '<p>typo fixed</p>');
    await h.flush();

    const [, contentWrite, ...rest] = h.server.writes.filter(write => write.id === 'c1');
    assert.equal(contentWrite.kind, 'set');
    assert.deepEqual(rest, []);
    for (const field of PROGRESS_KEYS) {
      assert.equal(field in contentWrite.data, false, field);
    }
    assert.equal(h.server.cards.get('c1').termRichText, '<p>typo fixed</p>');
    assert.deepEqual(progressOf(h.server.cards.get('c1')), progressOf(otherDevice(99)));
    assert.equal(h.pending('c1'), false);

    await h.connect();
    assert.deepEqual(progressOf(h.cards().find(card => card.id === 'c1')), progressOf(otherDevice(99)));
  });

  test('a content edit after a new local answer carries the new local score', async () => {
    const h = await fixture();
    await h.rate('c1', true);
    await h.connect();
    await h.rate('c1', true);
    await h.edit('c1', '<p>edited after answering again</p>');
    await h.flush();

    const writes = h.server.writes.filter(write => write.id === 'c1');
    const local = h.cards().find(card => card.id === 'c1');
    assertRated(local, 2);
    // Mobile syncs after each change while online, so it may confirm the second answer as
    // its own update first. Otherwise the content write must carry the unsent score.
    const [contentWrite] = writes.filter(write => write.kind === 'set');
    if (writes.filter(write => write.kind === 'update').length === 1) {
      assertFullWriteCarries(contentWrite.data, local);
    } else for (const field of PROGRESS_KEYS) assert.equal(field in contentWrite.data, false, field);
    assert.deepEqual(writes.filter(write => write.kind === 'set').length, 1);
    assert.deepEqual(progressOf(h.server.cards.get('c1')), progressOf(local));
    assert.equal(h.pending('c1'), false);

    // Once confirmed, a later content edit no longer sends the score.
    await h.edit('c1', '<p>second edit</p>');
    await h.flush();
    const last = h.server.writes.filter(write => write.id === 'c1').at(-1);
    assert.equal(last.kind, 'set');
    for (const field of PROGRESS_KEYS) assert.equal(field in last.data, false, field);
  });

  test('recordFamiliarity on a deleted card is a no-op', async () => {
    const h = await fixture();
    h.server.cards.delete('c1');
    await h.connect();
    assert.equal(h.cards().some(card => card.id === 'c1'), false);
    const before = h.durable();
    const writes = h.server.writes.length;

    await h.rate('c1', true);
    await h.flush();

    assert.deepEqual(h.durable(), before);
    assert.equal(h.pending('c1'), false);
    assert.equal(h.server.writes.length, writes);
    assert.equal(h.server.cards.has('c1'), false);
  });
}

module.exports = { DELETE_FIELD, firestoreFixture, registerLearnedSyncTests, seedData };
