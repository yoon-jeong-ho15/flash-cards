// The phone and the web app on one account: today's list and its answers follow the learner between them.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');
const types = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));
const { firestoreFixture } = require('../../../tests/learned-sync-fixture.cjs');
const { createHarness } = require('../../web/tests/support.cjs');
const { hookRenderer } = require('../../web/tests/hookRenderer.cjs');
const { harness, load, user, accountKey, emptySnapshot, tick } = require('./helpers.cjs');
const { hasListItems } = load('../../../packages/shared/src/quizKinds.ts');

const DAY = 86400000;
const plain = value => JSON.parse(JSON.stringify(value ?? null));
const today = () => types.localDay(Date.now());

const cloudSource = esbuild.buildSync({ entryPoints: [path.resolve(__dirname, '../src/platform/cloud.ts')], bundle: true, platform: 'node',
  format: 'cjs', write: false, external: ['./firebase', 'firebase/firestore', 'firebase/storage', 'expo-crypto'] }).outputFiles[0].text;
function phoneCloud(sdk) {
  const module = { exports: {} };
  const mocks = { './firebase': { auth: { currentUser: { uid: 'a' } }, configured: true, db: {}, storage: {} }, 'firebase/firestore': sdk,
    'firebase/storage': {}, 'expo-crypto': { randomUUID: require('node:crypto').randomUUID } };
  new Function('require', 'module', 'exports', cloudSource)(id => mocks[id], module, module.exports);
  return module.exports.cloud;
}

/** 30 cards reviewed days ago, 10 of them a day. */
function account() {
  return firestoreFixture({
    folders: [{ id: 'f1', userId: 'a', title: 'folder', createdAt: 1, dailyNew: 0, dailyReview: 10 }],
    sets: [{ id: 's1', userId: 'a', folderId: 'f1', title: 'set', createdAt: 1, updatedAt: 1 }],
    cards: Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, userId: 'a', setId: 's1', order: i, termRichText: `t${i}`, definitionRichText: `d${i}`,
      memory: { stability: 5, difficulty: 5, due: Date.now(), lastReview: Date.now() - (60 - i) * DAY, reps: 2, lapses: 0 } })),
  });
}

async function phone(server) {
  const h = harness(phoneCloud(server.sdk), new Map([[accountKey('a'), JSON.stringify(emptySnapshot())]]));
  await h.store.switchUser(user('a'));
  await h.store.sync();
  const state = h.store.getState;
  const device = {
    state,
    picks: () => state().preferences.today,
    cards: () => state().cards,
    online: online => h.store.setOnline(online),
    // What the today tab does whenever it renders.
    open: async () => {
      const { folders, sets, cards, preferences } = state();
      const next = types.refreshTodayPicks(preferences.today, types.todayGroups(folders, sets, cards), hasListItems, Date.now());
      if (next !== preferences.today) await h.store.saveToday(next);
      await device.settle();
    },
    save: async picks => { await h.store.saveToday(picks); await device.settle(); },
    answer: (id, correct) => h.store.recordReview(id, { kind: 'choice', correct }),
    settle: async () => { for (let i = 0; i < 5; i++) { await h.store.sync(false); await tick(); } },
    foreground: async () => { await h.store.sync(); await device.settle(); },
  };
  return device;
}

function web(server) {
  const src = path.resolve(__dirname, '../../web/src');
  const storage = new Map();
  const overrides = {
    [path.join(src, 'services/flashcardService.ts')]: null,
    [path.join(src, 'lib/firebase.ts')]: { db: {}, auth: { currentUser: { uid: 'a' } }, isFirebaseConfigured: true },
    'firebase/firestore': server.sdk,
  };
  const app = createHarness({}, storage, overrides);
  const state = app.store.getState;
  state().setUser({ uid: 'a' });
  // The real hook, on the real store and storage.
  const renderer = hookRenderer();
  const screen = createHarness({}, storage, { react: renderer.react,
    [path.join(src, 'store/useFlashcardStore.ts')]: { useFlashcardStore: select => select(state()) } });
  const { useTodayPicks } = screen.load(path.join(src, 'hooks/useTodayPicks.ts'));
  const device = {
    state,
    storage,
    picks: () => renderer.render(() => useTodayPicks()).picks,
    cards: () => state().cards,
    open: async () => { await state().initCloudSync(); device.picks(); await device.settle(); },
    answer: (id, correct) => state().recordReview(id, { kind: 'choice', correct }),
    settle: async () => { for (let i = 0; i < 5; i++) { await state().flushPendingSync(); await tick(); device.picks(); } },
    comeBack: async () => { await state().checkToday(); await device.settle(); },
  };
  return device;
}

const session = device => plain(types.startTodaySession(device.picks(), 'f1', 'choice', device.cards()));
const answerAll = async (device, ids, wrong) => {
  for (const id of ids) await device.answer(id, !wrong.includes(id));
  await device.settle();
};

test('a review started on the phone goes on in the web app, wrong answers included', async () => {
  const server = account();
  const mobile = await phone(server);
  await mobile.open();
  const { ids } = session(mobile);
  assert.equal(ids.length, 10);
  await answerAll(mobile, ids.slice(0, 4), [ids[1]]);

  const desktop = web(server);
  await desktop.open();
  assert.deepEqual(session(desktop), { day: today(), ids: ids.slice(4), answeredEarlier: { right: [ids[0], ids[2], ids[3]], wrong: [ids[1]], unknown: [] } });

  await answerAll(desktop, ids.slice(4, 9), [ids[5]]);
  await mobile.foreground();
  const { answeredEarlier: earlier, ids: left } = session(mobile);
  assert.deepEqual(left, [ids[9]]);
  assert.deepEqual([earlier.right.length, earlier.wrong.sort(), earlier.unknown], [7, [ids[1], ids[5]].sort(), []]);
});

test('a web tab left open picks up what the phone did, and reads the cards only then', async () => {
  const server = account();
  const desktop = web(server);
  await desktop.open();
  const { ids } = session(desktop);
  const mobile = await phone(server);
  await mobile.open();
  assert.deepEqual(session(mobile).ids, ids);

  let reads = server.serverReads.length;
  await desktop.comeBack();
  assert.equal(server.serverReads.length, reads, 'nothing new, so no cards are read');

  await answerAll(mobile, ids.slice(0, 3), [ids[0]]);
  reads = server.serverReads.length;
  await desktop.comeBack();
  assert.ok(server.serverReads.length > reads);
  assert.deepEqual(session(desktop), { day: today(), ids: ids.slice(3), answeredEarlier: { right: [ids[1], ids[2]], wrong: [ids[0]], unknown: [] } });
});

test('answers given offline on both devices are joined, on the list made first', async () => {
  const server = account();
  const mobile = await phone(server);
  mobile.online(false);
  await mobile.open();
  const { ids } = session(mobile);
  await answerAll(mobile, ids.slice(0, 2), [ids[0]]);

  await new Promise(resolve => setTimeout(resolve, 5));
  const desktop = web(server);
  await desktop.open();
  await answerAll(desktop, [ids[2]], [ids[2]]);
  mobile.online(true);
  await mobile.foreground();
  await desktop.comeBack();
  for (const device of [mobile, desktop])
    assert.deepEqual(session(device), { day: today(), ids: ids.slice(3), answeredEarlier: { right: [ids[1]], wrong: [ids[0], ids[2]], unknown: [] } });
  assert.ok(types.sameTodayPicks(plain(mobile.picks()), plain(desktop.picks())));
});

test('extra cards and finished bundles are shared too', async () => {
  const server = account();
  const mobile = await phone(server);
  await mobile.open();
  const { ids } = session(mobile);
  await answerAll(mobile, ids, []);
  const { folders, sets } = mobile.state();
  const more = types.drawMore(mobile.picks(), types.todayGroups(folders, sets, mobile.cards())[0], 'more-review', mobile.cards(), Date.now());
  await mobile.save(more);
  const desktop = web(server);
  await desktop.open();
  assert.deepEqual(plain(desktop.picks().folders.f1.bundles['more-review']), more.folders.f1.bundles['more-review']);
});

test('without the server rules for it both apps sync as before', async () => {
  const server = account();
  server.denyToday = true;
  const warn = console.warn;
  console.warn = () => {};
  try {
    const mobile = await phone(server);
    await mobile.open();
    const { ids } = session(mobile);
    await answerAll(mobile, ids.slice(0, 2), []);
    assert.deepEqual([mobile.state().status, mobile.state().error], ['synced', null]);
    const desktop = web(server);
    await desktop.open();
    assert.deepEqual([desktop.state().syncStatus, desktop.state().syncError], ['synced', null]);
    assert.equal(session(desktop).ids.length, 10, 'its own list');
    await answerAll(desktop, session(desktop).ids.slice(0, 1), []);
    assert.equal(desktop.state().syncStatus, 'synced');
  } finally { console.warn = warn; }
});

test("yesterday's shared list is replaced, and one from a time zone a day ahead is left alone", async () => {
  const server = account();
  const listOf = day => ({ day, folders: {} });
  server.today.set('a', { day: types.addDays(today(), -1), picks: JSON.stringify(listOf(types.addDays(today(), -1))) });
  const mobile = await phone(server);
  assert.equal(mobile.picks(), undefined);
  await mobile.open();
  assert.deepEqual(JSON.parse(server.today.get('a').picks), plain(mobile.picks()));

  const ahead = { day: types.addDays(today(), 1), picks: JSON.stringify(listOf(types.addDays(today(), 1))) };
  server.today.set('a', ahead);
  const { ids } = session(mobile);
  await answerAll(mobile, ids.slice(0, 1), []);
  assert.deepEqual(server.today.get('a'), ahead);
  assert.equal(session(mobile).ids.length, 9);
});

test('a save based on an older list drops nothing that arrived meanwhile', async () => {
  const server = account();
  const mobile = await phone(server);
  await mobile.open();
  const stale = mobile.picks();
  const { ids } = session(mobile);
  await mobile.answer(ids[0], true);
  await mobile.save(types.markTodayDone(stale, 'f1', 'choice', today()));
  assert.deepEqual(mobile.picks().results, { [ids[0]]: true });
  assert.deepEqual(mobile.picks().folders.f1.done, ['choice']);
});

// ---- study log ----

const webLogKey = 'flashcards_study_log_v1:user:a';
/** Every device's numbers of today, added up: [devices, answered, correct]. */
const studied = days => {
  const counts = Object.values(days[today()] ?? {});
  return [counts.length, counts.reduce((sum, [n]) => sum + n, 0), counts.reduce((sum, [, n]) => sum + n, 0)];
};

test('answers on both devices add up on both', async () => {
  const server = account();
  const mobile = await phone(server);
  const desktop = web(server);
  await desktop.open();
  await answerAll(mobile, ['c0', 'c1', 'c2'], ['c1']);
  await answerAll(desktop, ['c3', 'c4'], []);
  await mobile.foreground();
  await desktop.open();
  assert.deepEqual(studied(mobile.state().preferences.studyLog.days), [2, 5, 4]);
  assert.deepEqual(studied(JSON.parse(desktop.storage.get(webLogKey)).days), [2, 5, 4]);
});

test('without the server rules cards still sync and the log goes later', async () => {
  const server = account();
  server.denyStudyLog = true;
  const { warn } = console;
  console.warn = () => {};
  try {
    const mobile = await phone(server);
    await answerAll(mobile, ['c0'], []);
    assert.deepEqual([mobile.state().status, mobile.state().error], ['synced', null]);
    assert.equal(server.cards.get('c0').memory.reps, 3);
    assert.equal(server.studyLog.size, 0);
    server.denyStudyLog = false;
    await mobile.foreground();
  } finally { console.warn = warn; }
  assert.deepEqual(studied(JSON.parse(server.studyLog.get('a').days)), [1, 1, 1]);
});
