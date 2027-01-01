const test = require('node:test');
const assert = require('node:assert/strict');
const { readFile, rm } = require('node:fs/promises');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const esbuild = require('esbuild');
const { DELETE_FIELD, firestoreFixture, registerLearnedSyncTests, seedData } = require('../../../tests/learned-sync-fixture.cjs');
const { registerSetDeleteTests } = require('../../../tests/set-delete-sync-regressions.cjs');
const { registerAccountPullTests } = require('../../../tests/account-pull-regressions.cjs');
const { harness, user, accountKey, emptySnapshot } = require('./helpers.cjs');

async function fixture(firestoreOverride) {
  const context = { uid: 'a', batches: [], uploads: [], queries: [], records: {}, objects: new Set() };
  const native = { auth: { get currentUser() { return { uid: context.uid }; } }, configured: true, db: {}, storage: {} };
  const firestore = {
    doc: (_, name, id) => ({ name, id }), collection: (_, name) => name,
    where: (field, operator, value) => ({ field, operator, value }),
    query: (name, condition) => { context.queries.push({ name, condition }); return name; },
    getDocsFromServer: async name => ({ docs: (context.records[name] || []).map(([id,data]) => ({ id, data: () => data })) }),
    deleteField: () => DELETE_FIELD,
    runTransaction: async (_, update) => update({ get: async () => ({ data: () => undefined }), set: () => {} }),
    writeBatch: () => { const operations = []; return { set: (doc, data, options) => operations.push({ type: 'set', doc, data, options }), delete: doc => operations.push({ type: 'delete', doc }), commit: async () => (() => { if (context.failBatch === context.batches.length + 1) throw Error('batch failed'); context.batches.push(operations); })() }; },
  };
  const storage = {
    ref: (_, path) => path,
    uploadBytesResumable: (ref, bytes) => { context.uploads.push({ ref, bytes }); context.objects.add(ref); const task = Promise.resolve({ ref }); task.cancel = () => {}; return task; },
    getDownloadURL: async ref => { if (context.lookupError) throw Object.assign(Error('lookup failed'), { code: context.lookupError }); if (!context.objects.has(ref)) throw Object.assign(Error('missing'), { code: 'storage/object-not-found' }); return `https://firebasestorage.googleapis.com/${ref}`; },
  };
  const compiled = await esbuild.build({ entryPoints: [path.resolve(__dirname, '../src/platform/cloud.ts')], bundle: true, platform: 'node', format: 'cjs', write: false,
    plugins: [{ name: 'platform-fixtures', setup(build) {
      build.onResolve({ filter: /^(\.\/firebase|firebase\/firestore|firebase\/storage|expo-crypto)$/ }, args => ({ path: args.path, external: true }));
    } }],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(id => ({ './firebase': native, 'firebase/firestore': firestoreOverride ?? firestore, 'firebase/storage': storage, 'expo-crypto': { CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, randomUUID: require('node:crypto').randomUUID, digest: (algorithm, bytes) => require('node:crypto').webcrypto.subtle.digest(algorithm, bytes) } })[id], module, module.exports);
  return { cloud: module.exports.cloud, context };
}
test('native cloud transport uses web collections, splits batches at 400, clears removed optional fields and checks the active account', async () => {
  const { cloud, context } = await fixture();
  const sets = Array.from({ length: 401 }, (_, i) => ({ id: `s${i}`, title: '세트', createdAt: 1, updatedAt: 1 }));
  const outbox = Object.fromEntries(sets.map(d => [`sets:${d.id}`, { kind: 'sets', id: d.id, revision: 1, deleted: false }]));
  await cloud.push('a', { folders: [], sets, cards: [], revision: 1, preferences: {}, outbox }, () => true);
  assert.deepEqual(context.batches.map(batch => batch.length), [400,1]);
  assert.equal(context.batches[0][0].doc.name, 'flashcard_sets'); assert.equal(context.batches[0][0].data.userId, 'a'); assert.equal(context.batches[0][0].data.description, null);
  context.uid = 'b'; await assert.rejects(cloud.push('a', { sets, outbox }, () => true), /계정이 변경/); assert.equal(context.batches.length, 2);
});
test('offline images in fields and rich HTML become Storage URLs once, without mutating the local snapshot', async () => {
  const { cloud, context } = await fixture(); const data = 'data:image/jpeg;base64,YWJj';
  const card = { id: 'c', setId: 's', termRichText: `<p>질문<img src="${data}"></p>`, definitionRichText: '<p>답</p>', frontImageUrl: data, backImageUrl: data, imageUrl: data, learned: false };
  await cloud.push('a', { folders: [], sets: [], cards: [card], outbox: { 'cards:c': { kind: 'cards', id: 'c', revision: 1, deleted: false } } }, () => true);
  assert.equal(context.uploads.length, 1); assert.equal(Buffer.from(context.uploads[0].bytes).toString(), 'abc');
  const uploaded = context.batches[0][0].data;
  assert.match(uploaded.frontImageUrl, /^https:/); assert.equal(uploaded.frontImageUrl, uploaded.backImageUrl); assert.ok(uploaded.termRichText.includes(uploaded.frontImageUrl));
  assert.equal(card.frontImageUrl, data); assert.ok(card.termRichText.includes(data));
});
test('an oversize card is named and stops the push before anything is sent', async () => {
  const { cloud, context } = await fixture();
  const card = { id: 'big', setId: 's', termRichText: '한'.repeat(400000), definitionRichText: '' };
  await assert.rejects(cloud.push('a', { folders: [], sets: [], cards: [card], outbox: {
    'cards:big': { kind: 'cards', id: 'big', revision: 1, deleted: false } } }, () => true), /big.*너무 큽니다/);
  assert.equal(context.batches.length, 0);
});
test('cloud reads filter by account, normalize legacy images and orphan cards, and perform no writes or migrations', async () => {
  const { cloud, context } = await fixture();
  context.records = { flashcard_folders: [['f', { title: '폴더' }]], flashcard_sets: [['s', { title: '세트', folderId: 'f' }]], flashcard_cards: [['c', { setId: 's', imageUrl: 'https://example.com/old.jpg', learned: true }], ['orphan', { setId: 'missing' }]] };
  const data = await cloud.pull('a');
  assert.equal(data.cards.length, 1); assert.equal(data.cards[0].backImageUrl, 'https://example.com/old.jpg'); assert.equal(data.cards[0].familiarity, 75);
  assert.equal(context.queries.length, 3); assert.ok(context.queries.every(query => query.condition.field === 'userId' && query.condition.value === 'a'));
  assert.equal(context.batches.length, 0); assert.equal(context.uploads.length, 0);
});

test('readCard maps learned:true to 75 and null familiarity to unrated, and never keeps learned', async () => {
  const { cloud, context } = await fixture();
  const card = fields => ({ setId: 's', termRichText: '', definitionRichText: '', ...fields });
  context.records = { flashcard_folders: [], flashcard_sets: [['s', { title: '세트' }]], flashcard_cards: [
    ['legacy', card({ learned: true })],
    ['cleared', card({ familiarity: null, familiarityAt: null, learned: false })],
    ['scored', card({ familiarity: 40, familiarityAt: 7, learned: true })],
  ] };
  const cards = Object.fromEntries((await cloud.pull('a')).cards.map(item => [item.id, item]));
  assert.equal(cards.legacy.familiarity, 75); assert.equal('familiarityAt' in cards.legacy, false);
  assert.equal('familiarity' in cards.cleared, false); assert.equal('familiarityAt' in cards.cleared, false);
  assert.equal(cards.scored.familiarity, 40); assert.equal(cards.scored.familiarityAt, 7);
  for (const item of Object.values(cards)) assert.equal('learned' in item, false);
});

test('card writes send a locally changed score or deleteField, never null, and otherwise leave score fields out', async () => {
  const { cloud, context } = await fixture();
  const memory = { stability: 3, difficulty: 5, due: 99, lastReview: 9, reps: 1, lapses: 0 };
  const cards = [
    { id: 'rated', setId: 's', termRichText: '', definitionRichText: '', memory },
    { id: 'legacy', setId: 's', termRichText: '', definitionRichText: '', familiarity: 16, familiarityAt: 9, learned: true },
    { id: 'reset', setId: 's', termRichText: '', definitionRichText: '', learned: false },
    { id: 'stale', setId: 's', termRichText: '', definitionRichText: '', familiarity: 30, familiarityAt: 4, learned: true },
    { id: 'unrated', setId: 's', termRichText: '', definitionRichText: '' },
  ];
  await cloud.push('a', { folders: [], sets: [], cards, outbox: {
    'cards:rated': { kind: 'cards', id: 'rated', revision: 1, deleted: false, progressChanged: true },
    'cards:legacy': { kind: 'cards', id: 'legacy', revision: 1, deleted: false, progressChanged: true },
    'cards:reset': { kind: 'cards', id: 'reset', revision: 1, deleted: false, progressChanged: true },
    'cards:stale': { kind: 'cards', id: 'stale', revision: 1, deleted: false },
    'cards:unrated': { kind: 'cards', id: 'unrated', revision: 1, deleted: false },
  } }, () => true);
  const [rated, legacy, reset, stale, unrated] = context.batches[0].map(operation => operation.data);
  assert.deepEqual(rated.memory, memory);
  for (const field of ['familiarity', 'familiarityAt', 'learned']) assert.equal(field in rated, false, field);
  assert.equal(legacy.familiarity, 16); assert.equal(legacy.familiarityAt, 9); assert.equal(legacy.learned, DELETE_FIELD);
  assert.equal('memory' in legacy, false);
  for (const field of ['memory', 'familiarity', 'familiarityAt', 'learned']) {
    assert.equal(reset[field], DELETE_FIELD, field);
    assert.equal(field in stale, false, field);
    assert.equal(field in unrated, false, field);
  }
});

test('SHA-256 paths reuse objects across pushes and isolate accounts; only object-not-found permits upload', async () => {
  const { cloud, context } = await fixture();
  const original = 'data:image/jpeg;base64,YWJj';
  const snapshot = { cards: [{ id: 'c', termRichText: '', definitionRichText: '', frontImageUrl: original }], outbox: { c: { kind: 'cards', id: 'c', revision: 1 } } };
  await cloud.push('a', snapshot, () => true);
  await cloud.push('a', snapshot, () => true);
  assert.equal(context.uploads.length, 1);
  assert.equal(context.uploads[0].ref, 'cards/a/sha256_ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad.jpg');
  context.uid = 'b'; await cloud.push('b', snapshot, () => true);
  assert.equal(context.uploads.length, 2); assert.match(context.uploads[1].ref, /^cards\/b\//);
});

test('uploads report each successful conversion before a failed batch and safely parse only img src', async () => {
  const { cloud, context } = await fixture(); const original = 'data:image/png;base64,YWJj'; const results = [];
  const card = { id: 'c', termRichText: `<p>${original}</p><img data-src="${original}" src='${original}' alt="a > b">`, definitionRichText: `<IMG SRC=${original}>`, imageUrl: original };
  const snapshot = { cards: [card], outbox: { c: { kind: 'cards', id: 'c', revision: 1 } } };
  context.failBatch = 1;
  await assert.rejects(cloud.push('a', snapshot, () => true, async image => results.push(image)), /batch failed/);
  assert.equal(results.length, 1); assert.equal(results[0].cardId, 'c'); assert.equal(results[0].original, original);
  context.failBatch = 0;
  await cloud.push('a', snapshot, () => true);
  assert.equal(context.uploads.length, 1);
  const saved = context.batches[0][0].data;
  assert.ok(saved.termRichText.includes(`<p>${original}</p>`)); assert.ok(saved.termRichText.includes(`data-src="${original}"`));
  assert.ok(saved.definitionRichText.includes(results[0].url));
});

test('a failed second batch reuses previously uploaded objects on replay', async () => {
  const { cloud, context } = await fixture();
  const cards = Array.from({ length: 401 }, (_, i) => ({ id: `c${i}`, termRichText: '', definitionRichText: '', frontImageUrl: 'data:image/png;base64,YWJj' }));
  const snapshot = { cards, outbox: Object.fromEntries(cards.map(c => [c.id, { kind: 'cards', id: c.id, revision: 1 }])) };
  context.failBatch = 2; await assert.rejects(cloud.push('a', snapshot, () => true), /batch failed/);
  assert.equal(context.batches.length, 1);
  context.failBatch = 0; await cloud.push('a', snapshot, () => true);
  assert.equal(context.uploads.length, 1); assert.deepEqual(context.batches.map(b => b.length), [400, 400, 1]);
});

test('store and real cloud transport retain canonical URLs across rating/text edits and restart', async () => {
  const { harness, user, item, load } = require('./helpers.cjs');
  const { createEditorImages } = load('editor/editorImages.ts');
  const { cloud, context } = await fixture();
  const h = harness({ push: cloud.push });
  h.cloud.pull = async () => { const { folders, sets, cards } = h.store.getState(); return { folders, sets, cards }; };
  await h.store.switchUser(user('a'));
  const original = 'data:image/jpeg;base64,YWJj';
  await h.store.saveSet(undefined, { title: '세트' }, [{ ...item(), frontImageUrl: original, backImageUrl: original, imageUrl: original, definitionRichText: `<img src="${original}">` }]);
  h.cloud.available = true; await h.store.sync(false);
  const card = h.store.getState().cards[0]; assert.match(card.frontImageUrl, /^https:/);
  await h.store.recordReview(card.id, { kind: 'choice', correct: true }); await h.store.sync(false);
  await h.store.updateCard(card.id, { termRichText: '<p>edited</p>' }); await h.store.sync(false);
  assert.equal(context.uploads.length, 1);
  const restarted = harness({}, h.map).store; await restarted.switchUser(user('a'));
  assert.equal(restarted.getState().cards[0].frontImageUrl, card.frontImageUrl);
  const file = restarted.resolveImage(card.frontImageUrl);
  assert.equal(await readFile(fileURLToPath(file), 'utf8'), 'abc');
  assert.ok(restarted.displayHTML(restarted.getState().cards[0].definitionRichText).includes(file));
  const editor = createEditorImages(restarted.isLocalImage, restarted.loadImage);
  assert.deepEqual(await editor.prepare(restarted.getState().cards[0].definitionRichText), { html: `<img src="${original}">`, missing: 0 });
  assert.equal(editor.canonical(`<img src="${original}">`), `<img src="${card.frontImageUrl}">`);
  assert.equal(h.durable('a').cards[0].memory.reps, 1);
  await restarted.switchUser(user('b')); assert.equal(restarted.resolveImage(card.frontImageUrl), card.frontImageUrl);
});

const localImage = 'local-image:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad.jpg';
const cardPush = card => ({ folders: [], sets: [], cards: [card], outbox: { 'cards:c': { kind: 'cards', id: 'c', revision: 1, deleted: false } } });

test('pictures kept as files are read, uploaded to the same path as before and sent as https addresses', async () => {
  const { cloud, context } = await fixture(); const reads = [], uploaded = [];
  const card = { id: 'c', setId: 's', termRichText: `<img src="${localImage}">`, definitionRichText: '', frontImageUrl: localImage };
  await cloud.push('a', cardPush(card), () => true, async image => uploaded.push(image), undefined,
    async name => { reads.push(name); return 'data:image/jpeg;base64,YWJj'; });
  assert.deepEqual(reads, [localImage.slice('local-image:'.length)]);
  assert.deepEqual(context.uploads.map(({ ref }) => ref), ['cards/a/sha256_ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad.jpg']);
  const sent = context.batches[0][0].data;
  assert.match(sent.frontImageUrl, /^https:/); assert.equal(sent.termRichText, `<img src="${sent.frontImageUrl}">`);
  assert.doesNotMatch(JSON.stringify(sent), /local-image:/);
  assert.deepEqual(uploaded, [{ cardId: 'c', original: localImage, url: sent.frontImageUrl }]);
});

test('a file that was uploaded before is sent by its known address without being read', async () => {
  const { cloud, context } = await fixture(); const url = 'https://example.com/known.jpg';
  const card = { id: 'c', setId: 's', termRichText: '', definitionRichText: '', frontImageUrl: localImage };
  await cloud.push('a', { ...cardPush(card), imageNames: { [url]: localImage.slice('local-image:'.length) } }, () => true, undefined, undefined,
    async () => assert.fail('read'));
  assert.equal(context.uploads.length, 0); assert.equal(context.batches[0][0].data.frontImageUrl, url);
});

test('a card whose picture file is gone stops the sync and stays queued', async () => {
  const { harness, item, user } = require('./helpers.cjs');
  const { cloud, context } = await fixture();
  const h = harness({ push: cloud.push }); await h.store.switchUser(user('a'));
  await h.store.saveSet(undefined, { title: '세트' }, [{ ...item(), frontImageUrl: 'data:image/jpeg;base64,YWJj' }]);
  await rm(fileURLToPath(h.store.resolveImage(localImage)));
  h.cloud.available = true; await h.store.sync(false);
  assert.deepEqual([h.store.getState().status, h.store.getState().error], ['error', '카드의 사진 원본을 찾을 수 없습니다: 질문\n카드를 열어 사진을 지우거나 다시 첨부해 주세요.']);
  assert.equal(context.uploads.length, 0); assert.equal(context.batches.length, 0);
  assert.equal(Object.keys(h.durable('a').outbox).length, 2);
});

test('the message about a lost original starts with the text of the card', async () => {
  const { cloud } = await fixture();
  const lost = '카드의 사진 원본을 찾을 수 없습니다', advice = '\n카드를 열어 사진을 지우거나 다시 첨부해 주세요.';
  for (const [termRichText, definitionRichText, start] of [
    [`<p>${'가'.repeat(20)}</p>`, '<p>답</p>', `: ${'가'.repeat(20)}`],
    [`<p>${'😀'.repeat(21)}</p>`, '<p>답</p>', `: ${'😀'.repeat(20)}…`],
    [`<img src="${localImage}">`, '<p>뒷면 &amp; 답</p>', ': 뒷면 & 답'],
    [`<img src="${localImage}">`, '', ''],
  ]) {
    const card = { id: 'c', setId: 's', termRichText, definitionRichText, frontImageUrl: localImage };
    await assert.rejects(cloud.push('a', cardPush(card), () => true, undefined, undefined, async () => null), { message: lost + start + advice });
  }
});

test('an uploaded picture whose file is gone keeps its address when the card is edited after a restart', async () => {
  const { harness, item, user } = require('./helpers.cjs');
  const { cloud, context } = await fixture();
  const h = harness({ push: cloud.push }); await h.store.switchUser(user('a'));
  h.cloud.pull = async () => { const { folders, sets, cards } = h.store.getState(); return { folders, sets, cards }; };
  await h.store.saveSet(undefined, { title: '세트' }, [{ ...item(), frontImageUrl: 'data:image/jpeg;base64,YWJj' }]);
  h.cloud.available = true; await h.store.sync(false);
  const { id, frontImageUrl } = h.store.getState().cards[0]; assert.match(frontImageUrl, /^https:/);
  await rm(fileURLToPath(h.store.resolveImage(frontImageUrl)));
  const restarted = harness({ push: cloud.push }, h.map); await restarted.store.switchUser(user('a'));
  restarted.cloud.pull = async () => { const { folders, sets, cards } = restarted.store.getState(); return { folders, sets, cards }; };
  assert.equal(restarted.store.resolveImage(frontImageUrl), frontImageUrl);
  await restarted.store.updateCard(id, { termRichText: '<p>edited</p>', frontImageUrl });
  restarted.cloud.available = true; await restarted.store.sync(false);
  assert.equal(context.uploads.length, 1);
  assert.equal(context.batches.at(-1).find(({ data }) => data.termRichText)?.data.frontImageUrl, frontImageUrl);
  assert.deepEqual([restarted.store.getState().cards[0].frontImageUrl, restarted.store.getState().imageNames], [frontImageUrl, {}]);
});

test('permission/connection errors do not trigger another file upload', async () => {
  const { cloud, context } = await fixture();
  const snapshot = { cards: [{ id: 'c', termRichText: '', definitionRichText: '', frontImageUrl: 'data:image/png;base64,YWJj' }], outbox: { c: { kind: 'cards', id: 'c', revision: 1 } } };
  for (const code of ['storage/unauthorized', 'storage/retry-limit-exceeded']) {
    context.lookupError = code;
    await assert.rejects(cloud.push('a', snapshot, () => true), /lookup failed/);
  }
  assert.equal(context.uploads.length, 0); assert.equal(context.batches.length, 0);
});

test('uploaded object is reused after local conversion persistence fails and the app restarts', async () => {
  const { harness, item, user } = require('./helpers.cjs');
  const { cloud, context } = await fixture();
  const h = harness({ push: cloud.push }); await h.store.switchUser(user('a'));
  await h.store.saveSet(undefined, { title: '세트' }, [{ ...item(), frontImageUrl: 'data:image/png;base64,YWJj' }]);
  const write = h.storage.save;
  h.storage.save = async (...args) => {
    if (context.uploads.length) throw Error('disk full');
    await write(...args);
  };
  h.cloud.available = true; await h.store.sync(false);
  assert.equal(h.store.getState().status, 'error'); assert.equal(context.uploads.length, 1);
  const restarted = harness({ push: cloud.push }, h.map);
  restarted.cloud.pull = async () => { const { folders, sets, cards } = restarted.store.getState(); return { folders, sets, cards }; };
  await restarted.store.switchUser(user('a')); restarted.cloud.available = true; await restarted.store.sync(false);
  assert.equal(context.uploads.length, 1); assert.match(restarted.store.getState().cards[0].frontImageUrl, /^https:/);
  assert.equal(Object.keys(restarted.store.getState().outbox).length, 0);
});

async function syncFixture({ legacy = false, existingSet = false, legacySet = false } = {}) {
  const data = seedData(existingSet);
  const server = firestoreFixture(data);
  const snapshot = { ...emptySnapshot(), ...data };
  if (legacy) {
    snapshot.cards[2].termRichText = '<p>legacy queued edit</p>';
    snapshot.outbox = { 'cards:c3': { kind: 'cards', id: 'c3', revision: 1, deleted: false } };
    snapshot.revision = 1;
  }
  if (legacySet) {
    snapshot.outbox = { 'sets:s2': { kind: 'sets', id: 's2', revision: 1, deleted: false } };
    snapshot.revision = 1;
  }
  const map = new Map([[accountKey('a'), JSON.stringify(snapshot)]]);
  let h;
  const reload = async () => {
    const { cloud } = await fixture(server.sdk);
    h = harness({ ...cloud, available: false }, map);
    await h.store.switchUser(user('a'));
  };
  await reload();
  return {
    server, reload,
    createSet: async () => {
      const cards = [1, 2].map(index => ({ termRichText: '<p>Card ' + index + '</p>', definitionRichText: '' }));
      const setId = await h.store.saveSet(undefined, { title: 'offline set' }, cards);
      return { setId, cardIds: h.store.getState().cards.filter(card => card.setId === setId).map(card => card.id) };
    },
    renameSet: (id, title) => h.store.saveSet(id, { title },
      h.store.getState().cards.filter(card => card.setId === id)),
    deleteSet: id => h.store.deleteSet(id),
    queued: token => {
      const operation = h.durable('a').outbox[token];
      if (operation) return { state: operation.writeState, deleted: operation.deleted };
    },
    rate: (id, correct) => h.store.recordReview(id, { kind: 'choice', correct }),
    resetProgress: setId => h.store.resetProgress(setId),
    edit: (id, termRichText) => h.store.updateCard(id, { termRichText }),
    editInSet: (id, termRichText) => h.store.saveSet('s1', { title: 'set' },
      h.store.getState().cards.map(card => card.id === id ? { ...card, termRichText } : card)),
    create: async (termRichText) => {
      const setId = await h.store.saveSet(undefined, { title: 'new set' }, [{ termRichText, definitionRichText: '' }]);
      return h.store.getState().cards.find(card => card.setId === setId).id;
    },
    connect: () => {
      h.cloud.available = true;
      return h.store.sync();
    },
    flush: () => h.store.sync(false),
    pending: (id) => Boolean(h.store.getState().outbox[`cards:${id}`]),
    status: () => h.store.getState().status,
    error: () => h.store.getState().error,
    lastSyncedAt: () => h.store.getState().lastSyncedAt,
    durable: () => h.durable('a'),
    cards: () => h.store.getState().cards,
  };
}
registerLearnedSyncTests(syncFixture, { memory: true });
registerAccountPullTests(syncFixture);
registerSetDeleteTests(syncFixture);

test('resetting progress deletes the stored score instead of writing null', async () => {
  const h = await syncFixture();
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
  const h = await syncFixture();
  await h.rate('c1', true);
  await h.connect();
  assert.equal(h.server.cards.get('c1').memory.reps, 1);
  await h.resetProgress('s1');
  await h.flush();
  const writes = h.server.writes.filter(write => write.id === 'c1');
  assert.deepEqual(writes[1].data, { memory: DELETE_FIELD, familiarity: DELETE_FIELD, familiarityAt: DELETE_FIELD, learned: DELETE_FIELD });
  assert.equal('memory' in h.server.cards.get('c1'), false);
});

test('reset with a content edit deletes server memory', async () => {
  const h = await syncFixture();
  await h.rate('c1', true);
  await h.connect();
  assert.equal(h.server.cards.get('c1').memory.reps, 1);
  // Offline, so the reset and the edit reach the server together as one full write.
  await h.reload();
  await h.resetProgress('s1');
  await h.edit('c1', '<p>edited after reset</p>');
  await h.connect();
  const last = h.server.writes.filter(write => write.id === 'c1').at(-1);
  assert.equal(last.kind, 'set');
  assert.equal(last.data.memory, DELETE_FIELD);
  assert.equal(last.data.familiarity, DELETE_FIELD);
  assert.equal('memory' in h.server.cards.get('c1'), false);
  assert.equal(h.server.cards.get('c1').termRichText, '<p>edited after reset</p>');
});

test('progress write sends memory only', async () => {
  const h = await syncFixture();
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
  const snapshot = { ...emptySnapshot(), ...data };
  snapshot.cards[0] = { ...snapshot.cards[0], familiarity: 40, familiarityAt: 5 };
  delete snapshot.cards[0].learned;
  snapshot.outbox = { 'cards:c1': { kind: 'cards', id: 'c1', revision: 1, deleted: false, learnedOnly: true, writeState: 'existing' } };
  snapshot.revision = 1;
  const { cloud } = await fixture(server.sdk);
  const map = new Map([[accountKey('a'), JSON.stringify(snapshot)]]);
  const h = harness({ ...cloud, available: false }, map);
  await h.store.switchUser(user('a'));
  h.cloud.available = true; await h.store.sync();
  const writes = server.writes.filter(write => write.id === 'c1');
  assert.deepEqual(writes.map(write => write.kind), ['update']);
  assert.deepEqual(writes[0].data, { familiarity: 40, familiarityAt: 5, learned: DELETE_FIELD });
  assert.equal('memory' in writes[0].data, false);
  assert.equal(h.store.getState().status, 'synced');
  assert.equal(Boolean(h.store.getState().outbox['cards:c1']), false);
});

test('content write keeps remote memory', async () => {
  const h = await syncFixture();
  const remote = { stability: 30, difficulty: 4, due: 9e12, lastReview: 7, reps: 5, lapses: 1 };
  h.server.cards.set('c1', { ...h.server.cards.get('c1'), memory: remote });
  h.server.cards.set('c2', { ...h.server.cards.get('c2'), memory: remote });
  await h.edit('c1', '<p>typo fixed</p>');
  await h.rate('c2', true);
  await h.edit('c2', '<p>typo fixed too</p>');
  await h.connect();
  const unchanged = h.server.writes.filter(write => write.id === 'c1');
  assert.deepEqual(unchanged.map(write => write.kind), ['set']);
  assert.equal('memory' in unchanged[0].data, false);
  assert.deepEqual(h.server.cards.get('c1').memory, remote);
  // A card this device answered does carry its memory.
  const answered = h.server.writes.filter(write => write.id === 'c2' && write.kind === 'set');
  assert.equal(answered.length, 1);
  assert.equal(answered[0].data.memory.reps, 1);
});

test('a legacy-only card from the server is not queued after load', async () => {
  const h = await syncFixture();
  h.server.cards.set('c1', { ...h.server.cards.get('c1'), familiarity: 80, familiarityAt: 1 });
  await h.connect();
  const card = h.cards().find(item => item.id === 'c1');
  assert.equal(card.familiarity, 80);
  assert.equal('memory' in card, false);
  assert.equal(h.pending('c1'), false);
  assert.deepEqual(h.server.writes, []);
});

test('a broken memory from the server is dropped and the card falls back to its legacy score', async () => {
  const h = await syncFixture();
  h.server.cards.set('c1', { ...h.server.cards.get('c1'), familiarity: 60, familiarityAt: 2,
    memory: { stability: -4, difficulty: 5, due: 1, lastReview: 1, reps: 1, lapses: 0 } });
  h.server.cards.set('c2', { ...h.server.cards.get('c2'), memory: { stability: 2 } });
  await h.connect();
  assert.equal(h.cards().length > 1, true);
  assert.equal(h.status(), 'synced');
  const c1 = h.cards().find(item => item.id === 'c1'), c2 = h.cards().find(item => item.id === 'c2');
  assert.equal('memory' in c1, false);
  assert.equal(c1.familiarity, 60);
  assert.equal('memory' in c2, false);
  assert.equal(h.pending('c1'), false);
});

test('mobile retires a stale body and uses the winning version only for a new edit', async () => {
  const h = await syncFixture();
  const { randomUUID } = require('node:crypto');
  const card = h.server.cards.get('c1');
  const winningVersion = randomUUID();
  const attempts = [];
  h.server.beforeBatch = async entries => {
    for (const { id, data } of entries.filter(entry => entry.name === 'flashcard_cards')) {
      attempts.push(data.termRichText);
      const base = h.server.cards.get(id)?.contentVersion ?? null;
      if (data.baseContentVersion !== base) {
        throw Object.assign(Error('version conflict'), { code: 'permission-denied' });
      }
    }
  };
  await h.edit('c1', 'mobile offline edit');
  h.server.cards.set('c1', { ...card, termRichText: 'web edit', contentVersion: winningVersion, baseContentVersion: null });
  await h.connect();

  assert.match(h.error(), /충돌한 편집/);
  assert.equal(h.pending('c1'), false);
  assert.equal(h.durable().cardConflicts.c1.termRichText, 'mobile offline edit');
  assert.equal(h.cards().find(c => c.id === 'c1').termRichText, 'web edit');
  await h.reload();
  await h.connect();
  assert.deepEqual(attempts, ['mobile offline edit']);

  await h.edit('c1', 'new mobile edit');
  await h.flush();
  const saved = h.server.cards.get('c1');
  assert.equal(saved.termRichText, 'new mobile edit');
  assert.equal(saved.baseContentVersion, winningVersion);
  assert.equal(h.cards().find(c => c.id === 'c1').contentVersion, saved.contentVersion);
});

async function multiAccountFixture(beforeBatch = async () => {}) {
  const { deferred } = require('./helpers.cjs');
  const context = {
    uid: 'a',
    writes: [],
    collections: {
      flashcard_folders: new Map([['f1', { id: 'f1', userId: 'a', title: 'folder', createdAt: 1 }]]),
      flashcard_sets: new Map([
        ['s1', { id: 's1', userId: 'a', folderId: 'f1', title: 'set A', createdAt: 1, updatedAt: 1 }],
        ['bs1', { id: 'bs1', userId: 'b', folderId: null, title: 'set B', createdAt: 1, updatedAt: 1 }],
      ]),
      flashcard_cards: new Map([
        ['c1', { id: 'c1', userId: 'a', setId: 's1', order: 0, termRichText: 'original A', definitionRichText: 'answer A', learned: false, contentVersion: 'v0' }],
        ['bc1', { id: 'bc1', userId: 'b', setId: 'bs1', order: 0, termRichText: 'original B', definitionRichText: 'answer B', learned: false, contentVersion: 'bv0' }],
      ]),
    },
  };
  const native = { auth: { get currentUser() { return context.uid ? { uid: context.uid } : null; } }, configured: true, db: {}, storage: {} };
  const firestore = {
    doc: (_, name, id) => ({ name, id }),
    collection: (_, name) => name,
    documentId: () => '__name__',
    where: (field, operator, value) => {
      assert.equal(operator, '==');
      return { field, value };
    },
    query: (name, ...filters) => ({ name, filters }),
    deleteField: () => DELETE_FIELD,
    runTransaction: async () => undefined, getDocsFromServer: async ({ name, filters }) => {
      const docs = Array.from(context.collections[name], ([id, data]) => ({ id, data }))
        .filter(({ id, data }) => filters.every(({ field, value }) => (field === '__name__' ? id : data[field]) === value))
        .map(({ id, data }) => ({ id, data: () => ({ ...data }) }));
      return { docs, empty: docs.length === 0 };
    },
    deleteDoc: async ({ name, id }) => {
      context.writes.push({ kind: 'delete', name, id });
      context.collections[name].delete(id);
    },
    updateDoc: async ({ name, id }, data) => {
      context.writes.push({ kind: 'update', name, id, data: { ...data } });
      context.collections[name].set(id, { ...context.collections[name].get(id), ...data });
    },
    writeBatch: () => {
      const entries = [];
      return {
        set: (doc, data) => entries.push({ kind: 'set', ...doc, data: { ...data } }),
        delete: doc => entries.push({ kind: 'delete', ...doc }),
        commit: async () => {
          await beforeBatch(entries);
          for (const entry of entries) {
            context.writes.push(entry);
            if (entry.kind === 'delete') context.collections[entry.name].delete(entry.id);
            else context.collections[entry.name].set(entry.id, { ...context.collections[entry.name].get(entry.id), ...entry.data });
          }
        },
      };
    },
  };
  const compiled = await esbuild.build({
    entryPoints: [path.resolve(__dirname, '../src/platform/cloud.ts')],
    bundle: true, platform: 'node', format: 'cjs', write: false,
    plugins: [{ name: 'platform-fixtures', setup(build) {
      build.onResolve({ filter: /^(\.\/firebase|firebase\/firestore|firebase\/storage|expo-crypto)$/ }, args => ({ path: args.path, external: true }));
    } }],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(id => ({
    './firebase': native,
    'firebase/firestore': firestore,
    'firebase/storage': {},
    'expo-crypto': { CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, randomUUID: require('node:crypto').randomUUID, digest: (a, b) => require('node:crypto').webcrypto.subtle.digest(a, b) },
  })[id], module, module.exports);
  const { cloud } = module.exports;
  const map = new Map([
    [accountKey('a'), JSON.stringify({
      ...emptySnapshot(),
      folders: [context.collections.flashcard_folders.get('f1')],
      sets: [context.collections.flashcard_sets.get('s1')],
      cards: [context.collections.flashcard_cards.get('c1')],
    })],
    [accountKey('b'), JSON.stringify({
      ...emptySnapshot(),
      sets: [context.collections.flashcard_sets.get('bs1')],
      cards: [{ ...context.collections.flashcard_cards.get('bc1'), termRichText: 'pending B' }],
      revision: 1,
      outbox: { 'cards:bc1': { kind: 'cards', id: 'bc1', revision: 1, deleted: false, writeState: 'existing' } },
    })],
  ]);
  const h = harness({ ...cloud, available: false }, map);
  return { ...h, context, deferred };
}

test('mobile write acknowledgement after logout and switching to B clears A queue without touching B or overwriting later remote edits', async () => {
  const { deferred } = require('./helpers.cjs');
  const enteredA = deferred();
  const gateA = deferred();
  const gateB = deferred();
  const h = await multiAccountFixture(async entries => {
    if (entries.some(e => e.id === 'c1')) {
      enteredA.resolve();
      await gateA.promise;
    } else if (entries.some(e => e.id === 'bc1')) {
      await gateB.promise;
    }
  });
  await h.store.switchUser(user('a'));
  h.cloud.available = true;
  await h.store.updateCard('c1', { termRichText: 'edited by A' });
  const syncA = h.store.sync(false);
  await enteredA.promise;

  h.context.uid = null;
  await h.store.switchUser(null);
  h.context.uid = 'b';
  h.cloud.available = false;
  await h.store.switchUser(user('b'));
  const bStateBefore = {
    sets: h.store.getState().sets,
    cards: h.store.getState().cards,
    outbox: h.store.getState().outbox,
    status: h.store.getState().status,
    error: h.store.getState().error,
  };
  const bDurableBefore = h.durable('b');

  gateA.resolve();
  await syncA;

  assert.equal(h.store.getState().user.uid, 'b');
  assert.deepEqual({
    sets: h.store.getState().sets,
    cards: h.store.getState().cards,
    outbox: h.store.getState().outbox,
    status: h.store.getState().status,
    error: h.store.getState().error,
  }, bStateBefore);
  assert.deepEqual(h.durable('b'), bDurableBefore);

  const durableA = h.durable('a');
  assert.deepEqual(durableA.outbox, {});
  const versionFromA = h.context.collections.flashcard_cards.get('c1').contentVersion;
  assert.equal(durableA.cards[0].contentVersion, versionFromA);

  h.context.collections.flashcard_cards.set('c1', {
    ...h.context.collections.flashcard_cards.get('c1'),
    termRichText: 'edited by other device',
    contentVersion: 'v2-other-device',
  });
  const writesBeforeRelogin = h.context.writes.length;

  h.context.uid = null;
  await h.store.switchUser(null);
  h.context.uid = 'a';
  h.cloud.available = true;
  await h.store.switchUser(user('a'));
  await h.store.sync();

  gateB.resolve();
  assert.equal(h.context.writes.length, writesBeforeRelogin);
  assert.equal(h.context.collections.flashcard_cards.get('c1').termRichText, 'edited by other device');
  assert.equal(h.store.getState().cards.find(c => c.id === 'c1').termRichText, 'edited by other device');
  assert.equal(h.durable('a').cards[0].termRichText, 'edited by other device');
});

test('mobile first write acknowledgement arriving after A relogs in and makes a newer edit keeps the newer edit queued and sends it', async () => {
  const { deferred } = require('./helpers.cjs');
  const firstEntered = deferred();
  const firstGate = deferred();
  const secondEntered = deferred();
  const secondGate = deferred();
  let batchCount = 0;
  const h = await multiAccountFixture(async entries => {
    if (!entries.some(e => e.id === 'c1')) return;
    batchCount++;
    if (batchCount === 1) {
      firstEntered.resolve();
      await firstGate.promise;
    } else {
      secondEntered.resolve();
      await secondGate.promise;
    }
  });
  await h.store.switchUser(user('a'));
  h.cloud.available = true;
  await h.store.updateCard('c1', { termRichText: 'first edit' });
  const sync1 = h.store.sync(false);
  await firstEntered.promise;

  h.context.uid = null;
  await h.store.switchUser(null);
  h.context.uid = 'a';
  await h.store.switchUser(user('a'));
  await h.store.updateCard('c1', { termRichText: 'second edit' });

  firstGate.resolve();
  await sync1;
  await secondEntered.promise;

  const cardWrites = () => h.context.writes.filter(write => write.id === 'c1');
  const firstWriteVersion = cardWrites()[0].data.contentVersion;
  assert.equal(cardWrites()[0].data.termRichText, 'first edit');
  assert.equal(h.store.getState().outbox['cards:c1'].revision, 2);
  assert.equal(h.store.getState().cards.find(c => c.id === 'c1').termRichText, 'second edit');
  assert.equal(h.store.getState().cards.find(c => c.id === 'c1').contentVersion, firstWriteVersion);
  const durableMid = h.durable('a');
  assert.equal(durableMid.outbox['cards:c1'].revision, 2);

  secondGate.resolve();
  await h.store.sync(false);

  assert.equal(batchCount, 2);
  assert.equal(h.context.collections.flashcard_cards.get('c1').termRichText, 'second edit');
  assert.equal(cardWrites()[1].data.baseContentVersion, firstWriteVersion);
  assert.deepEqual(h.store.getState().outbox, {});
  assert.deepEqual(h.durable('a').outbox, {});
  assert.equal(h.store.getState().status, 'synced');
});

test('mobile failed write after logout leaves the original account queue intact', async () => {
  const { deferred } = require('./helpers.cjs');
  const entered = deferred();
  const gate = deferred();
  const h = await multiAccountFixture(async () => {
    entered.resolve();
    await gate.promise;
    throw Object.assign(Error('network failure'), { code: 'unavailable' });
  });
  await h.store.switchUser(user('a'));
  h.cloud.available = true;
  await h.store.updateCard('c1', { termRichText: 'failed edit' });
  const syncA = h.store.sync(false);
  await entered.promise;

  h.context.uid = null;
  await h.store.switchUser(null);
  h.context.uid = 'b';
  h.cloud.available = false;
  await h.store.switchUser(user('b'));

  gate.resolve();
  await syncA;

  const durableA = h.durable('a');
  assert.ok(durableA.outbox['cards:c1']);
  assert.equal(h.store.getState().status, 'offline');
});
