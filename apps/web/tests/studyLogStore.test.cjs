const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { localDay } = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));
const { createHarness, seed, deferred, tick } = require('./support.cjs');
const { hookRenderer } = require('./hookRenderer.cjs');

const accountKey = 'flashcards_account_v1:user:a';
const logKey = 'flashcards_study_log_v1:user:a';
const right = { kind: 'choice', correct: true };
const wrong = { kind: 'choice', correct: false };
const today = () => localDay(Date.now());
const plain = value => JSON.parse(JSON.stringify(value ?? null));
const stored = (storage, key = logKey) => plain(storage.has(key) ? JSON.parse(storage.get(key)) : null);
/** This device's numbers of today in a stored log. */
const own = log => log.days[today()][log.device];

/** A signed-in tab on `storage`. Its cloud answers with the account it was given. */
function tab(service = {}, storage = new Map([[accountKey, JSON.stringify(seed.snapshot())]]), online = false) {
  const app = createHarness({ fetchAllData: async () => seed.data(), ...service }, storage);
  app.navigator.onLine = online;
  const state = app.store.getState;
  state().setUser({ uid: 'a' });
  return { ...app, state, answer: (id, answer = right) => state().recordReview(id, answer) };
}
/** Lets everything that is not held open finish; the study log runs beside the sync. */
async function settled() { for (let i = 0; i < 10; i++) await tick(); }
async function quietly(work) {
  const { warn } = console;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  try { await work(); } finally { console.warn = warn; }
  return warnings;
}

test('two tabs answering at once both count, as one device', async () => {
  const a = tab();
  const b = tab({}, a.storage);
  await Promise.all([a.answer('c1'), b.answer('c2')]);
  const log = stored(a.storage);
  assert.deepEqual(own(log), [2, 2]);
  assert.equal(Object.keys(log.days[today()]).length, 1);
});

test("a full storage keeps the card's answer", async () => {
  const a = tab();
  const { setItem } = a.localStorage;
  a.localStorage.setItem = (key, value) => { if (key === logKey) throw Error('QuotaExceededError'); setItem(key, value); };
  const warnings = await quietly(() => a.answer('c1'));
  assert.equal(warnings.length, 1);
  assert.equal(JSON.parse(a.storage.get(accountKey)).cards.find(card => card.id === 'c1').memory.reps, 1);
  assert.equal(a.state().storageError, null);
  assert.equal(a.storage.has(logKey), false);
});

test('a card deleted in another tab counts for nothing', async () => {
  const a = tab();
  const b = tab({}, a.storage);
  await b.state().deleteCard('c1');
  await a.answer('c1');
  assert.equal(a.storage.has(logKey), false);
});

test('an unreadable log starts again', async () => {
  const a = tab();
  a.storage.set(logKey, '{');
  await a.answer('c1');
  assert.deepEqual(own(stored(a.storage)), [1, 1]);
});

test('guests and accounts keep separate logs', async () => {
  const storage = new Map([['flashcards_account_v1:guest', JSON.stringify(seed.snapshot())]]);
  const a = createHarness({}, storage);
  a.navigator.onLine = false;
  a.store.getState().setUser(null);
  await a.store.getState().refreshAccount();
  await a.store.getState().recordReview('c1', wrong);
  assert.deepEqual(own(stored(storage, 'flashcards_study_log_v1:guest')), [1, 0]);
  a.store.getState().setUser({ uid: 'a' });
  assert.equal(storage.has(logKey), false);
});

test('the screen reads the log again when it changes, for the account signed in', () => {
  const storage = new Map();
  const renderer = hookRenderer();
  const state = { user: { uid: 'a' }, studyLogVersion: 0 };
  const h = createHarness({}, storage, { react: renderer.react,
    [path.join(createHarness().root, 'store/useFlashcardStore.ts')]: { useFlashcardStore: select => select(state) } });
  const { useStudyDays } = h.load(path.join(h.root, 'hooks/useStudyDays.ts'));
  const render = () => plain(renderer.render(() => useStudyDays()));
  assert.deepEqual(render(), {});
  const days = { '2026-12-24': { p: [5, 3] } };
  storage.set(logKey, JSON.stringify({ device: 'p', days }));
  state.studyLogVersion++;
  assert.deepEqual(render(), days);
  state.user = { uid: 'b' };
  assert.deepEqual(render(), {});
});

test('a page brought back by the browser reads the log again', () => {
  const renderer = hookRenderer();
  const calls = [];
  const state = { user: null, setUser() {}, initCloudSync() {}, setSyncStatus() {}, checkToday() {},
    refreshAccount: () => calls.push('account'), refreshStudyLog: () => calls.push('log') };
  const useFlashcardStore = Object.assign(select => select(state), { getState: () => state });
  const h = createHarness({}, new Map(), { react: renderer.react, 'firebase/auth': { onAuthStateChanged: () => () => {} },
    [path.join(createHarness().root, 'store/useFlashcardStore.ts')]: { useFlashcardStore } });
  const listeners = new Map();
  Object.assign(h.window, { addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: type => listeners.delete(type) });
  h.context.document = { addEventListener() {}, removeEventListener() {} };
  const { useAccountSyncLifecycle } = h.load(path.join(h.root, 'hooks/useAccountSyncLifecycle.ts'));
  renderer.render(() => useAccountSyncLifecycle());
  calls.length = 0;
  listeners.get('pageshow')();
  assert.deepEqual(calls.sort(), ['account', 'log']);
  renderer.cleanup();
  assert.equal(listeners.size, 0);
});

// ---- sync ----

test("the log goes after the cards and brings the other device's days", async () => {
  const calls = [];
  const other = { '2026-12-01': { phone: [4, 2] } };
  const a = tab({
    commitChanges: async () => { calls.push('cards'); },
    syncStudyLog: async (_uid, days) => { calls.push('log'); return { ...plain(days), ...other }; },
  });
  await a.answer('c1');
  a.navigator.onLine = true;
  const version = a.state().studyLogVersion;
  await a.state().flushPendingSync();
  assert.deepEqual(calls, ['cards', 'log']);
  assert.deepEqual(stored(a.storage).days['2026-12-01'], other['2026-12-01']);
  assert.deepEqual(own(stored(a.storage)), [1, 1]);
  assert.ok(a.state().studyLogVersion > version);
});

test('a slow study log holds up neither the sync result nor the first load', async () => {
  const asked = deferred();
  const reply = deferred();
  const a = tab({ syncStudyLog: async () => { asked.resolve(); return reply.promise; } }, undefined, true);
  const syncing = a.state().initCloudSync();
  await asked.promise;
  assert.equal(a.state().syncStatus, 'synced');
  assert.equal(a.state().isInitialSyncComplete, true);
  reply.resolve({});
  await syncing;
  assert.equal(a.state().syncStatus, 'synced');
  assert.equal(a.storage.has(logKey), false);
});

test('while a slow study log is on its way, cards, today and other tabs go on', async () => {
  const asked = deferred();
  const reply = deferred();
  let commits = 0, lists = 0;
  const service = {
    commitChanges: async () => { commits++; }, syncToday: async () => { lists++; },
    syncStudyLog: async () => { asked.resolve(); return reply.promise; },
  };
  const a = tab(service, undefined, true);
  await a.answer('c1');
  await asked.promise;
  await settled();
  const before = { commits, lists };
  await a.answer('c2');
  void a.state().checkToday();
  await settled();
  assert.equal(commits, before.commits + 1);
  assert.ok(lists > before.lists);
  assert.equal(a.state().syncStatus, 'synced');
  const other = tab(service, a.storage, true);
  void other.state().initCloudSync();
  await settled();
  assert.equal(other.state().isInitialSyncComplete, true);
  reply.resolve({});
  await settled();
});

test("an old account's slow study log does not hold up the next account", async () => {
  const asked = deferred();
  const reply = deferred();
  const sent = [];
  const a = tab({ syncStudyLog: async uid => {
    sent.push(uid);
    if (uid !== 'a') return {};
    asked.resolve();
    return reply.promise;
  } }, undefined, true);
  await a.answer('c1');
  await asked.promise;
  a.state().setUser({ uid: 'b' });
  void a.state().initCloudSync();
  await settled();
  assert.equal(a.state().isInitialSyncComplete, true);
  assert.equal(a.state().syncStatus, 'synced');
  assert.deepEqual(sent, ['a', 'b']);
  reply.resolve({});
  await settled();
});

test('a refused study log is no sync error and is not repeated', async () => {
  let calls = 0;
  const a = tab({ syncStudyLog: async () => { calls++; throw Error('missing rules'); } }, undefined, true);
  await quietly(async () => {
    await a.answer('c1');
    await a.state().flushPendingSync();
    await a.state().flushPendingSync();
    assert.equal(calls, 1);
    assert.equal(a.state().syncStatus, 'synced');
    assert.equal(a.state().syncError, null);
    await a.answer('c2');
    await a.state().flushPendingSync();
  });
  assert.equal(calls, 2);
  assert.deepEqual(own(stored(a.storage)), [2, 2]);
});

test('an answer given while the log is on its way goes next', async () => {
  const sent = [];
  const asked = deferred();
  const reply = deferred();
  const a = tab({ syncStudyLog: async (_uid, days) => {
    sent.push(Object.values(days[today()])[0][0]);
    if (sent.length === 1) { asked.resolve(); await reply.promise; }
    return plain(days);
  } }, undefined, true);
  await a.answer('c1');
  await asked.promise;
  await a.answer('c2');
  reply.resolve();
  await a.state().flushPendingSync();
  assert.deepEqual(sent, [1, 2]);
  assert.deepEqual(own(stored(a.storage)), [2, 2]);
});

test('a log that arrives after an account switch is dropped', async () => {
  const asked = deferred();
  const reply = deferred();
  const a = tab({ syncStudyLog: async uid => {
    if (uid !== 'a') return {};
    asked.resolve();
    return reply.promise;
  } }, undefined, true);
  await a.answer('c1');
  await asked.promise;
  const before = a.storage.get(logKey);
  a.state().setUser({ uid: 'b' });
  reply.resolve({ '2026-12-01': { phone: [4, 2] } });
  await a.state().flushPendingSync();
  await tick();
  assert.equal(a.storage.has('flashcards_study_log_v1:user:b'), false);
  assert.equal(a.storage.get(logKey), before);
});

test('offline answers go once online', async () => {
  const sent = [];
  const a = tab({ syncStudyLog: async (_uid, days) => { sent.push(plain(days)); return days; } });
  await a.answer('c1');
  await a.answer('c2', wrong);
  assert.equal(sent.length, 0);
  a.navigator.onLine = true;
  await a.state().initCloudSync();
  assert.deepEqual(Object.values(sent.at(-1)[today()]), [[2, 1]]);
});
