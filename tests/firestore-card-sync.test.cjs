const { after, before, beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { initializeTestEnvironment, assertFails } = require('@firebase/rules-unit-testing');
const firestore = require('firebase/firestore');
const { createHarness, deferred } = require('../apps/web/tests/support.cjs');

const { deleteField, disableNetwork, doc, enableNetwork, getDocFromServer, setDoc, updateDoc } = firestore;
const uid = 'a';
const card = { id: 'c1', userId: uid, setId: 's1', order: 0, termRichText: '원본',
  definitionRichText: '뒷면', learned: false };
const cardRef = db => doc(db, 'flashcard_cards', card.id);
const accountKey = 'flashcards_account_v1:user:a';
const firstEdit = '첫 번째 편집';
const secondEdit = '두 번째 편집';
let env;

before(async () => {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^127\.0\.0\.1:\d+$/);
  env = await initializeTestEnvironment({
    projectId: 'demo-flash-cards-firestore',
    firestore: { rules: readFileSync(path.join(__dirname, '../firestore.rules'), 'utf8') },
  });
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'flashcard_sets', card.setId), { id: card.setId, userId: uid, title: '세트' });
    await setDoc(cardRef(db), card);
  });
});
after(async () => { await env?.cleanup(); });

function tab(storage) {
  const db = env.authenticatedContext(uid).firestore();
  const started = deferred();
  const submitted = deferred();
  const writes = [];
  const src = path.resolve(__dirname, '../apps/web/src');
  const harness = createHarness({}, storage, {
    [path.join(src, 'services/flashcardService.ts')]: null,
    [path.join(src, 'lib/firebase.ts')]: { db, auth: { currentUser: { uid } }, isFirebaseConfigured: true },
    'firebase/firestore': {
      ...firestore,
      // Objects from the harness's realm are not plain objects to the SDK, so they are copied here as in writeBatch.
      runTransaction: (client, update) => firestore.runTransaction(client, transaction => update({
        get: target => transaction.get(target),
        set: (target, data) => transaction.set(target, { ...data }),
      })),
      writeBatch(client) {
        const batch = firestore.writeBatch(client);
        const bodies = [];
        return {
          set(target, data, options) {
            if (target.parent.id === 'flashcard_cards') bodies.push(data.termRichText);
            batch.set(target, { ...data }, { ...options });
          },
          commit() {
            const work = batch.commit();
            writes.push(...bodies);
            if (bodies.length) {
              started.resolve();
              submitted.resolve(work.then(() => 'written', error => error.code));
            }
            return work;
          },
        };
      },
    },
  });
  let timeout;
  harness.context.setTimeout = (callback, milliseconds) => {
    if (milliseconds !== 20_000) return setTimeout(callback, milliseconds);
    timeout = callback;
    return callback;
  };
  harness.context.clearTimeout = timer => {
    if (typeof timer !== 'function') clearTimeout(timer);
    else if (timeout === timer) timeout = undefined;
  };
  const state = () => harness.store.getState();
  const service = harness.load(path.join(src, 'services/flashcardService.ts')).flashcardService;
  state().setUser({ uid });
  return {
    db, state, service, writes, started, submitted,
    expire() { assert.equal(typeof timeout, 'function'); timeout(); },
    pull: () => state().initCloudSync(),
    edit: text => state().updateCard(card.id, { termRichText: text }),
  };
}

for (const sharedStorage of [true, false]) {
  const title = sharedStorage ? 'shared browser outbox' : 'separate outboxes';
  test(`the late first edit loses to the committed second edit with ${title}`, { timeout: 30_000 }, async () => {
    const storageA = new Map();
    const storageB = sharedStorage ? storageA : new Map();
    const a = tab(storageA);
    const b = tab(storageB);
    assert.notEqual(a.db, b.db);
    assert.notEqual(a.service, b.service);
    await a.pull();
    await b.pull();

    // Submit A's write through its real SDK while holding its outbound traffic.
    // B keeps its own active Firestore connection.
    await disableNetwork(a.db);
    try {
      await a.edit(firstEdit);
      const pending = a.state().flushPendingSync();
      const stage = await Promise.race([
        a.started.promise.then(() => 'submitted'),
        pending.then(() => a.state().syncError),
      ]);
      assert.equal(stage, 'submitted');
      a.expire();
      await pending;
      assert.match(a.state().syncError, /시간이 초과/);

      await b.edit(secondEdit);
      await b.state().flushPendingSync();
      assert.equal(b.state().syncStatus, 'synced');
      assert.equal((await getDocFromServer(cardRef(b.db))).data().termRichText, secondEdit);
    } finally {
      await enableNetwork(a.db);
    }
    assert.equal(await a.submitted.promise, 'permission-denied');
    await a.service.waitForWrites();
    assert.equal(JSON.parse(storageA.get(accountKey)).cards[0].termRichText, secondEdit);
    if (!sharedStorage) {
      const saved = JSON.parse(storageA.get(accountKey));
      assert.deepEqual(saved.pendingSync.cardIds, []);
      assert.equal(saved.cardConflicts[card.id].termRichText, firstEdit);
      assert.match(a.state().syncError, /충돌한 편집/);
    }

    const reopenedA = tab(storageA);
    const reopenedB = tab(storageB);
    await reopenedA.pull();
    await reopenedB.pull();
    for (const reopened of [reopenedA, reopenedB]) {
      assert.equal(reopened.state().cards[0].termRichText, secondEdit);
      assert.deepEqual(reopened.writes, []);
    }
    assert.deepEqual(a.writes, [firstEdit]);
    assert.deepEqual(b.writes, [secondEdit]);
    assert.equal((await getDocFromServer(cardRef(b.db))).data().termRichText, secondEdit);
  });
}

test('a late successful write advances the base of the next local edit', { timeout: 30_000 }, async () => {
  const a = tab(new Map());
  await a.pull();
  await disableNetwork(a.db);
  let next;
  try {
    await a.edit(firstEdit);
    const pending = a.state().flushPendingSync();
    assert.equal(await Promise.race([
      a.started.promise.then(() => 'submitted'),
      pending.then(() => a.state().syncError),
    ]), 'submitted');
    a.expire();
    await pending;
    assert.match(a.state().syncError, /시간이 초과/);
    await a.edit(secondEdit);
    next = a.state().flushPendingSync();
  } finally {
    await enableNetwork(a.db);
  }
  assert.equal(await a.submitted.promise, 'written');
  await next;
  assert.deepEqual(a.writes, [firstEdit, secondEdit]);
  const saved = (await getDocFromServer(cardRef(a.db))).data();
  assert.equal(saved.termRichText, secondEdit);
  assert.ok(saved.baseContentVersion);
  assert.equal(a.state().cards[0].contentVersion, saved.contentVersion);
});

test('legacy cards accept learned-only updates and one initial content version', async () => {
  const owner = env.authenticatedContext(uid).firestore();
  const foreign = env.authenticatedContext('b').firestore();
  const target = cardRef(owner);
  await updateDoc(target, { learned: true });
  assert.equal((await getDocFromServer(target)).data().contentVersion, undefined);
  await assertFails(updateDoc(target, { termRichText: 'old client edit' }));
  const newTarget = doc(owner, 'flashcard_cards', 'new');
  await assertFails(setDoc(newTarget, { ...card, id: 'new' }));
  await assertFails(setDoc(newTarget, { ...card, id: 'new', contentVersion: randomUUID() }));
  await setDoc(newTarget, { ...card, id: 'new', baseContentVersion: null, contentVersion: randomUUID() });

  const version = randomUUID();
  await updateDoc(target, { termRichText: secondEdit, baseContentVersion: null, contentVersion: version });
  await assertFails(updateDoc(target, { termRichText: firstEdit, baseContentVersion: null, contentVersion: randomUUID() }));
  await assertFails(updateDoc(target, { termRichText: firstEdit, contentVersion: deleteField() }));
  await assertFails(updateDoc(cardRef(foreign), { termRichText: firstEdit, baseContentVersion: version, contentVersion: randomUUID() }));
  await updateDoc(target, { learned: false });
  const saved = (await getDocFromServer(target)).data();
  assert.equal(saved.termRichText, secondEdit);
  assert.equal(saved.contentVersion, version);
  assert.equal(saved.learned, false);
});

test('familiarity progress updates are allowed without a content version, invalid ones are denied', async () => {
  const owner = env.authenticatedContext(uid).firestore();
  const target = cardRef(owner);
  await updateDoc(target, { familiarity: 42, familiarityAt: 1, learned: deleteField() });
  let saved = (await getDocFromServer(target)).data();
  assert.equal(saved.familiarity, 42);
  assert.equal(saved.familiarityAt, 1);
  assert.equal(saved.learned, undefined);
  assert.equal(saved.contentVersion, undefined);

  await updateDoc(target, { familiarity: deleteField(), familiarityAt: deleteField() });
  saved = (await getDocFromServer(target)).data();
  assert.equal(saved.familiarity, undefined);
  assert.equal(saved.familiarityAt, undefined);

  // An old mobile client still sends learned only.
  await updateDoc(target, { learned: true });
  assert.equal((await getDocFromServer(target)).data().learned, true);

  await assertFails(updateDoc(target, { familiarity: 101 }));
  await assertFails(updateDoc(target, { familiarity: -1 }));
  await assertFails(updateDoc(target, { familiarity: 4.5 }));
  await assertFails(updateDoc(target, { familiarity: 42, familiarityAt: 1.5 }));
  await assertFails(updateDoc(target, { familiarity: 42, termRichText: 'x' }));
  await assertFails(updateDoc(cardRef(env.authenticatedContext('b').firestore()), { familiarity: 42, familiarityAt: 1 }));
});

const memory = { stability: 5, difficulty: 5.5, due: 1_800_000_000_000, lastReview: 1_790_000_000_000, reps: 1, lapses: 0 };

test('memory progress updates are validated', async () => {
  const owner = env.authenticatedContext(uid).firestore();
  const target = cardRef(owner);
  await updateDoc(target, { memory });
  let saved = (await getDocFromServer(target)).data();
  assert.deepEqual(saved.memory, memory);
  assert.equal(saved.contentVersion, undefined);
  await updateDoc(target, { memory: { ...memory, stability: 2.5, difficulty: 7 } });

  // Reset removes memory and the legacy fields together.
  await updateDoc(target, { memory: deleteField(), familiarity: deleteField(), familiarityAt: deleteField(), learned: deleteField() });
  saved = (await getDocFromServer(target)).data();
  assert.equal(saved.memory, undefined);
  // Queued legacy progress still works.
  await updateDoc(target, { familiarity: 42, familiarityAt: 1, learned: deleteField() });

  const withoutKey = key => { const { [key]: _, ...rest } = memory; return rest; };
  const bad = [
    { ...memory, stability: 0 }, { ...memory, difficulty: 0.5 }, { ...memory, difficulty: 11 },
    { ...memory, due: 1.5 }, { ...memory, lastReview: 1.5 }, { ...memory, reps: -1 }, { ...memory, reps: 1.5 },
    { ...memory, lapses: -1 }, { ...memory, lapses: 1.5 }, { ...memory, extra: 1 }, { ...memory, stability: '5' },
    withoutKey('stability'), withoutKey('difficulty'), withoutKey('due'),
    withoutKey('lastReview'), withoutKey('reps'), withoutKey('lapses'), 5,
  ];
  for (const value of bad) await assertFails(updateDoc(target, { memory: value }));
  await assertFails(updateDoc(target, { memory, termRichText: 'x' }));
  await assertFails(updateDoc(cardRef(env.authenticatedContext('b').firestore()), { memory }));
});

test('content writes validate memory, and may delete it', async () => {
  const owner = env.authenticatedContext(uid).firestore();
  const target = cardRef(owner);
  const created = doc(owner, 'flashcard_cards', 'c2');
  const fresh = { id: 'c2', userId: uid, setId: 's1', order: 1, termRichText: 'a', definitionRichText: 'b' };
  await assertFails(setDoc(created, { ...fresh, contentVersion: randomUUID(), baseContentVersion: null, memory: { ...memory, stability: 0 } }));
  await setDoc(created, { ...fresh, contentVersion: randomUUID(), baseContentVersion: null, memory });
  assert.deepEqual((await getDocFromServer(created)).data().memory, memory);

  await assertFails(setDoc(target, { termRichText: 'x', baseContentVersion: null, contentVersion: randomUUID(), memory: { ...memory, reps: -1 } }, { merge: true }));
  const first = randomUUID();
  await setDoc(target, { termRichText: 'x', baseContentVersion: null, contentVersion: first, memory }, { merge: true });
  assert.deepEqual((await getDocFromServer(target)).data().memory, memory);
  await setDoc(target, { termRichText: 'y', baseContentVersion: first, contentVersion: randomUUID(), memory: deleteField() }, { merge: true });
  assert.equal((await getDocFromServer(target)).data().memory, undefined);
});

test("today's list belongs to its account only, and two devices join theirs in it", async () => {
  const picks = (id, at, results) => ({ day: '2027-01-10', results, folders: { f: { newPerDay: 0, reviewPerDay: 2,
    bundles: { choice: [id, 'c2'], list: [], new: [] }, done: [], pickStamps: { new: { rev: 0, at }, review: { rev: 0, at } } } } });
  const devices = [tab(new Map()), tab(new Map())];
  const [first, second] = [picks('c1', 1, { c1: true }), picks('c3', 2, { c2: false })];
  await Promise.all([devices[0].service.syncToday(uid, first.day, first), devices[1].service.syncToday(uid, first.day, second)]);
  const joined = { ...first, results: { c1: true, c2: false } };
  assert.deepEqual(JSON.parse(JSON.stringify(await devices[1].service.syncToday(uid, first.day, undefined))), joined);

  const target = client => doc(client, 'flashcard_today', uid);
  const { db } = devices[0];
  const valid = { day: first.day, picks: '{}' };
  await setDoc(target(db), valid);
  for (const bad of [{ day: first.day }, { ...valid, day: 'today' }, { ...valid, picks: {} }, { ...valid, extra: 1 }, { ...valid, picks: 'x'.repeat(900000) }])
    await assertFails(setDoc(target(db), bad));
  for (const other of [env.authenticatedContext('b').firestore(), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDocFromServer(target(other)));
    await assertFails(setDoc(target(other), valid));
  }
});

test('the study log belongs to its account only, and two devices add up in it', async () => {
  const plain = value => JSON.parse(JSON.stringify(value));
  const devices = [tab(new Map()), tab(new Map())];
  const phone = { '2026-12-24': { p: [5, 3] } };
  const web = { '2026-12-24': { w: [2, 2] } };
  await Promise.all([devices[0].service.syncStudyLog(uid, phone), devices[1].service.syncStudyLog(uid, web)]);
  const joined = { '2026-12-24': { p: [5, 3], w: [2, 2] } };
  assert.deepEqual(plain(await devices[0].service.syncStudyLog(uid, {})), joined);
  // Sent again, as after a lost answer: nothing is counted twice.
  assert.deepEqual(plain(await devices[1].service.syncStudyLog(uid, web)), joined);

  const target = client => doc(client, 'flashcard_study_log', uid);
  const { db } = devices[0];
  const valid = { days: '{}' };
  await setDoc(target(db), valid);
  for (const bad of [{}, { days: {} }, { ...valid, extra: 1 }, { days: 'x'.repeat(900000) }])
    await assertFails(setDoc(target(db), bad));
  for (const other of [env.authenticatedContext('b').firestore(), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDocFromServer(target(other)));
    await assertFails(setDoc(target(other), valid));
  }
});
