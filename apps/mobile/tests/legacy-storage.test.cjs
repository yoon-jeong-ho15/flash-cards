const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');
const { load, nodeFiles, nodeDatabase, accountKey } = require('./helpers.cjs');

const { createAccountStorage } = load('core/accountStorage.ts');
const { createImageFiles } = load('core/imageFiles.ts');
const { readLargeValue, withRecovery } = load('core/legacyRecovery.ts');

const unreadable = '기기에 저장된 데이터를 읽을 수 없습니다. 저장소를 확인한 뒤 다시 시도해 주세요.';
const sha256 = async bytes => createHash('sha256').update(bytes).digest('hex');
const dataUrl = text => `data:image/png;base64,${Buffer.from(text).toString('base64')}`;
const nameOf = text => `${createHash('sha256').update(text).digest('hex')}.png`;
const ref = text => `local-image:${nameOf(text)}`;
const remote = 'https://x/remote?a=1&b=2';
const memory = { stability: 3, difficulty: 5, due: 2000, lastReview: 1000, reps: 1, lapses: 0 };
const set = id => ({ id, title: id, description: '', folderId: 'f1', cardCount: 0, createdAt: 1, updatedAt: 1 });
const card = (id, fields = {}) => ({ id, setId: 's1', termRichText: `<p>${id}</p>`, definitionRichText: '<p>답</p>', order: 0, ...fields });
const draft = (fields = {}) => ({ title: '초안', description: '', folderId: null, savedAt: 1, cards: [{ termRichText: '<p>q</p>', definitionRichText: '<p>a</p>', ...fields }] });
const draftKey = (uid, rest = 'new:root') => `${accountKey(uid)}:draft:${rest}`;
const old = {
  folders: [{ id: 'f1', title: '폴더', createdAt: 1 }],
  sets: [set('s1'), set('s2')],
  cards: [
    card('c1', { frontImageUrl: dataUrl('front'), definitionRichText: `<p>답 😀</p><img src="${dataUrl('body')}">` }),
    card('c2', { backImageUrl: remote }),
    card('c3', { setId: 's2', memory, familiarity: 50, familiarityAt: 1000 }),
  ],
  imageCache: { [remote]: dataUrl('remote') },
  cardConflicts: { c1: card('c1', { termRichText: `<img src='${dataUrl('conflict')}'>` }) },
  outbox: {
    'cards:c1': { kind: 'cards', id: 'c1', revision: 7, deleted: false, writeState: 'attempted' },
    'cards:c9': { kind: 'cards', id: 'c9', revision: 6, deleted: true },
  },
  revision: 7,
  preferences: {
    setSort: 'name-asc',
    today: { day: '2027-01-01', folders: { f1: { newPerDay: 5, reviewPerDay: 10, bundles: { choice: ['c1'], list: [] }, done: [] } }, results: { c1: true } },
    studyLog: { devices: { d1: { '2027-01-01': 3 } } },
  },
};
const moved = {
  ...old,
  cards: [
    { ...old.cards[0], frontImageUrl: ref('front'), definitionRichText: `<p>답 😀</p><img src="${ref('body')}">` },
    ...old.cards.slice(1),
  ],
  cardConflicts: { c1: { ...old.cardConflicts.c1, termRichText: `<img src='${ref('conflict')}'>` } },
  imageNames: { [remote]: nameOf('remote') },
};
delete moved.imageCache;
const oldDraft = draft({ frontImageUrl: dataUrl('draft') });
const movedDraft = draft({ frontImageUrl: ref('draft') });
const oldValues = () => ({ [accountKey('a')]: JSON.stringify(old), [draftKey('a')]: JSON.stringify(oldDraft) });

/** An account storage over the old values. `legacy.reads` lists every key read from them. */
function setup(values = oldValues()) {
  const map = new Map(Object.entries(values));
  const legacy = { reads: [], getItem: async key => { legacy.reads.push(key); return map.get(key) ?? null; }, getAllKeys: async () => [...map.keys()] };
  const db = nodeDatabase();
  const port = nodeFiles();
  const images = createImageFiles(port, sha256);
  const reopen = () => createAccountStorage({ open: async () => db, images, legacy });
  const rows = async table => (await db.all(`SELECT * FROM ${table}`)).length;
  return { map, legacy, db, port, images, reopen, rows, storage: reopen() };
}
const failure = () => Object.assign(new Error('no space left'), { code: 'ENOSPC' });
const plain = value => JSON.parse(JSON.stringify(value));

test('an old account moves over whole, and the old value is left as it was', async () => {
  const { map, storage, reopen, images } = setup();
  const before = new Map(map);
  const { snapshot, skippedDrafts } = await storage.load('a');
  assert.equal(skippedDrafts, 0);
  assert.deepEqual(snapshot, moved);
  assert.doesNotMatch(JSON.stringify(snapshot), /data:image/);
  assert.deepEqual(await storage.readDraft(draftKey('a')), movedDraft);
  for (const text of ['front', 'body', 'remote', 'conflict', 'draft']) assert.equal(await images.readDataUrl('a', nameOf(text)), dataUrl(text));
  assert.deepEqual(await reopen().load('a'), { snapshot: moved, skippedDrafts: 0 });
  assert.deepEqual(map, before);
});

test('an account is moved only once, so a removed draft does not come back', async () => {
  const { legacy, storage, reopen } = setup();
  await storage.load('a');
  await storage.removeDraft(draftKey('a'));
  legacy.reads.length = 0;
  await reopen().load('a');
  assert.deepEqual(legacy.reads, []);
  assert.equal(await reopen().readDraft(draftKey('a')), null);
});

test('data saved with decks moves over as sets', async () => {
  const { setId, ...rest } = card('c1');
  const { setId: _, ...conflict } = card('c1', { order: 2 });
  const { storage } = setup({ [accountKey()]: JSON.stringify({
    folders: [], decks: [set('d1')], cards: [{ ...rest, deckId: 'd1', learned: true }], cardConflicts: { c1: { ...conflict, deckId: 'd1' } },
    outbox: { 'decks:d1': { kind: 'decks', id: 'd1', revision: 1, deleted: false } }, revision: 1,
    preferences: { lastStudiedDeckId: 'd1', deckSort: 'name-asc' },
  }) });
  const { snapshot } = await storage.load();
  assert.deepEqual(snapshot, {
    folders: [], sets: [set('d1')], cards: [card('c1', { setId: 'd1', familiarity: 75 })],
    cardConflicts: { c1: card('c1', { setId: 'd1', order: 2 }) }, imageNames: {},
    outbox: { 'sets:d1': { kind: 'sets', id: 'd1', revision: 1, deleted: false } }, revision: 1,
    preferences: { lastStudiedSetId: 'd1', setSort: 'name-asc' },
  });
});

test('of several items with one id the last is kept', async () => {
  const last = { folder: { ...old.folders[0], title: '새 폴더' }, set: { ...set('s1'), title: '새 세트' }, card: card('c2', { termRichText: '<p>새 카드</p>' }) };
  const { storage, reopen } = setup({ [accountKey('a')]: JSON.stringify({
    ...old, folders: [...old.folders, last.folder], sets: [...old.sets, last.set], cards: [...old.cards, last.card],
  }) });
  const expected = { ...moved, folders: [last.folder], sets: [last.set, set('s2')], cards: [moved.cards[0], last.card, moved.cards[2]] };
  assert.deepEqual((await storage.load('a')).snapshot, expected);
  assert.deepEqual((await reopen().load('a')).snapshot, expected);
});

test('items stored in another order still move', async () => {
  const { storage } = setup({ [accountKey('a')]: JSON.stringify({ ...old, sets: [...old.sets].reverse(), cards: [...old.cards].reverse() }) });
  assert.deepEqual((await storage.load('a')).snapshot, moved);
});

/** Each breaks one step of the move and returns how to repair it. */
const replace = (target, key, make) => { const original = target[key]; target[key] = make(original); return () => { target[key] = original; }; };
const failRun = pattern => ({ db }) => replace(db, 'run', run => async (sql, params) => { if (pattern.test(sql)) throw failure(); return run(sql, params); });
const breaks = {
  'writing a picture': ({ port }) => replace(port, 'write', () => async () => { throw failure(); }),
  "writing a draft's picture": ({ port }) => {
    let writes = 0;
    return replace(port, 'write', write => async (...args) => { if (++writes === 5) throw failure(); return write(...args); });
  },
  'writing an item': failRun(/ items /),
  'writing a draft': failRun(/ drafts /),
  'writing the account': failRun(/ accounts /),
  'reading back': ({ db }) => replace(db, 'all', all => async (sql, params) => { if (/FROM items/.test(sql)) throw failure(); return all(sql, params); }),
  committing: ({ db }) => replace(db, 'transaction', transaction => work => transaction(async () => { await work(); throw failure(); })),
};
for (const [step, breakStep] of Object.entries(breaks)) {
  test(`a failure while ${step} moves nothing, and the next load completes`, async () => {
    const all = setup();
    const { map, storage, reopen, rows } = all;
    await storage.load('other'); // Creates the tables.
    const before = new Map(map);
    const repair = breakStep(all);
    await assert.rejects(storage.load('a'), { code: 'ENOSPC' });
    repair();
    assert.deepEqual([await rows('accounts'), await rows('items'), await rows('outbox'), await rows('drafts')], [1, 0, 0, 0]);
    assert.deepEqual(map, before);
    assert.deepEqual(await reopen().load('a'), { snapshot: moved, skippedDrafts: 0 });
    assert.deepEqual(await reopen().readDraft(draftKey('a')), movedDraft);
  });
}

test('anything read back differently undoes the move', async () => {
  const changes = [
    "UPDATE items SET body = json_set(body, '$.order', 9) WHERE id = 'c2'",
    "UPDATE items SET body = json_set(body, '$.title', 'x') WHERE id = 'f1'",
    "DELETE FROM items WHERE id = 's2'",
    "UPDATE outbox SET body = json_set(body, '$.revision', 1) WHERE key = 'cards:c1'",
    "DELETE FROM card_conflicts",
    "UPDATE image_urls SET name = 'x'",
    "UPDATE accounts SET revision = 1 WHERE account = 'user:a'",
    "UPDATE accounts SET preferences = json_set(preferences, '$.today.folders.f1.done', json('{}')) WHERE account = 'user:a'",
    "UPDATE drafts SET body = json_set(body, '$.title', 'x')",
    'DELETE FROM drafts',
  ];
  for (const sql of changes) {
    const { db, storage, reopen, rows } = setup();
    await storage.load('other');
    // Changes the rows once everything is written, just before the first read.
    let wrote = false;
    const { run, all } = db;
    db.run = async (...args) => { wrote = true; return run(...args); };
    db.all = async (...args) => { if (wrote) { wrote = false; await db.exec(sql); } return all(...args); };
    await assert.rejects(storage.load('a'), /달라/, sql);
    Object.assign(db, { run, all });
    assert.deepEqual([await rows('accounts'), await rows('items'), await rows('drafts')], [1, 0, 0], sql);
    assert.deepEqual((await reopen().load('a')).snapshot, moved, sql);
  }
});

test('an old value that cannot be understood is refused', async () => {
  const values = ['{invalid json', '', 'null', '[]', JSON.stringify({ ...old, cards: undefined }), JSON.stringify({ ...old, cards: [null] }),
    JSON.stringify({ ...old, folders: [null] }), JSON.stringify({ ...old, sets: [{ title: 'x' }] }), JSON.stringify({ ...old, outbox: { x: 1 } }),
    JSON.stringify({ ...old, imageCache: { [remote]: 1 } })];
  for (const value of values) {
    const { map, storage, rows } = setup({ [accountKey('a')]: value });
    await assert.rejects(storage.load('a'), { message: unreadable }, value);
    assert.equal(await rows('accounts'), 0, value);
    assert.equal(map.get(accountKey('a')), value);
  }
});

test('an old value or a key list that cannot be read is refused with its own error', async () => {
  for (const method of ['getItem', 'getAllKeys']) {
    const { legacy, storage, reopen, rows } = setup();
    const repair = replace(legacy, method, () => async () => { throw new Error('row too big'); });
    await assert.rejects(storage.load('a'), /row too big/);
    assert.equal(await rows('accounts'), 0);
    repair();
    assert.deepEqual((await reopen().load('a')).snapshot, moved);
  }
});

test('a draft that cannot be read is skipped and counted, the others move', async () => {
  const broken = draftKey('a', 's2');
  for (const value of [undefined, '{broken', '', 'null', '{}', '{"cards":{}}', '{"cards":[null]}']) {
    const { legacy, map, storage } = setup({ ...oldValues(), [broken]: value });
    if (value === undefined) replace(legacy, 'getItem', getItem => async key => { if (key === broken) throw new Error('row too big'); return getItem(key); });
    const { snapshot, skippedDrafts } = await storage.load('a');
    assert.equal(skippedDrafts, 1, value);
    assert.deepEqual(snapshot, moved);
    assert.deepEqual(await storage.readDraft(draftKey('a')), movedDraft);
    assert.equal(await storage.readDraft(broken), null);
    assert.equal(map.get(broken), value);
  }
});

test("only the account's own drafts move", async () => {
  const { legacy, storage, rows } = setup({ ...oldValues(), [draftKey('ab')]: JSON.stringify(draft()), [draftKey()]: '{broken' });
  assert.equal((await storage.load('a')).skippedDrafts, 0);
  assert.equal(await rows('drafts'), 1);
  assert.deepEqual(legacy.reads, [accountKey('a'), draftKey('a')]);
  assert.equal((await storage.load('ab')).skippedDrafts, 0);
  assert.deepEqual(await storage.readDraft(draftKey('ab')), draft());
});

test('a draft written before anything was saved moves too', async () => {
  const { storage, reopen } = setup({ [draftKey()]: JSON.stringify(oldDraft) });
  const { snapshot } = await storage.load();
  assert.deepEqual([snapshot.cards, snapshot.revision], [[], 0]);
  assert.deepEqual(await reopen().readDraft(draftKey()), movedDraft);
});

test('an unsupported picture stays in the card as it was', async () => {
  const svg = 'data:image/svg+xml;base64,PHN2Zy8+';
  const cards = [card('c1', { frontImageUrl: svg, termRichText: `<img src="${svg}">` }), card('c2', { frontImageUrl: remote })];
  const { storage } = setup({ [accountKey('a')]: JSON.stringify({ ...old, cards, imageCache: { [remote]: svg } }) });
  const { snapshot } = await storage.load('a');
  assert.deepEqual(snapshot.cards, cards);
  assert.deepEqual(snapshot.imageNames, {});
});

/** A copy of Android's AsyncStorage table. `parts` keeps every string `all` returned. */
async function androidTable(values) {
  const db = nodeDatabase();
  await db.exec('CREATE TABLE catalystLocalStorage (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  for (const [key, value] of Object.entries(values)) await db.run('INSERT INTO catalystLocalStorage VALUES (?, ?)', [key, value]);
  const parts = [];
  const { all } = db;
  db.all = async (...args) => {
    const rows = await all(...args);
    for (const row of rows) for (const value of Object.values(row)) if (typeof value === 'string') parts.push(value);
    return rows;
  };
  return { db, parts };
}

test('a large value is read in parts without breaking a character', async () => {
  const value = '가😀'.repeat(300000);
  const { db, parts } = await androidTable({ big: value, other: 'x' });
  assert.ok(await readLargeValue(db, 'big') === value);
  assert.deepEqual(parts.map(part => [...part].length), [500000, 100000]);
});

test('parts of any size add up to the value', async () => {
  const value = '😀a가😀😀b';
  const { db } = await androidTable({ value, empty: '' });
  for (let chunk = 1; chunk <= 7; chunk++) assert.equal(await readLargeValue(db, 'value', chunk), value);
  assert.equal(await readLargeValue(db, 'empty'), '');
  assert.equal(await readLargeValue(db, 'missing'), null);
});

test('all parts come in order from one query, so they belong to one version of the value', async () => {
  const { db, parts } = await androidTable({ value: 'abcdefg', other: 'UVWXYZ' });
  const { all } = db;
  let calls = 0;
  db.all = async (...args) => { calls++; return all(...args); };
  assert.equal(await readLargeValue(db, 'value', 2), 'abcdefg');
  assert.equal(calls, 1);
  assert.deepEqual(parts, ['ab', 'cd', 'ef', 'g']);
});

test('a value that does not add up to its length is refused', async () => {
  const { db } = await androidTable({ value: 'abcdef' });
  const { all } = db;
  db.all = async (...args) => (await all(...args)).slice(0, -1);
  await assert.rejects(readLargeValue(db, 'value', 2), { message: unreadable });
});

test('a draft written before its account was loaded is refused, and the account still moves', async () => {
  const { db, port, storage, reopen } = setup();
  await assert.rejects(storage.writeDraft(draftKey('a', 's2'), draft({ frontImageUrl: dataUrl('early') })), { message: '불러오지 않은 계정에는 저장할 수 없습니다.' });
  assert.deepEqual(await db.all('SELECT * FROM drafts'), []);
  assert.deepEqual(await port.list('user-a'), []);
  assert.deepEqual(await reopen().load('a'), { snapshot: moved, skippedDrafts: 0 });
  assert.deepEqual(await reopen().readDraft(draftKey('a')), movedDraft);
});

test('a moved account can be saved and read like any other', async () => {
  const { storage, reopen } = setup();
  const { snapshot } = await storage.load('a');
  const next = { ...snapshot, cards: snapshot.cards.slice(1), revision: 8 };
  await storage.save('a', snapshot, next);
  assert.deepEqual(plain((await reopen().load('a')).snapshot), plain(next));
});

test('only a value that cannot be read is recovered', async () => {
  const recovered = [];
  const broken = new Error('Row too big');
  const storage = { getAllKeys: async () => ['big', 'small'], getItem: async key => { if (key === 'big') throw broken; return key === 'small' ? 'value' : null; } };
  const legacy = withRecovery(storage, async key => { recovered.push(key); return 'big value'; });
  assert.deepEqual(await legacy.getAllKeys(), ['big', 'small']);
  assert.deepEqual([await legacy.getItem('small'), await legacy.getItem('none'), await legacy.getItem('big')], ['value', null, 'big value']);
  assert.deepEqual(recovered, ['big']);
});

/** platform/legacyStorage.ts on Android, over real folders. */
function platformFixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'flash-cards-legacy-'));
  const databases = path.join(dir, 'databases'), cache = path.join(dir, 'cache');
  [databases, cache].forEach(folder => mkdirSync(folder));
  const old = nodeDatabase(path.join(databases, 'RKStorage'));
  old.exec("CREATE TABLE catalystLocalStorage (key TEXT, value TEXT); INSERT INTO catalystLocalStorage VALUES ('big', 'big value')");
  old.close();
  const undeletable = new Set();
  const address = parts => path.join(...parts.map(part => part.path ?? part));
  class Entry {
    constructor(...parts) { this.path = address(parts); this.name = path.basename(this.path); this.uri = `file://${this.path}`; }
    get exists() { return existsSync(this.path); }
    delete() { if (undeletable.has(this.name)) throw new Error('busy'); rmSync(this.path, { recursive: true }); }
  }
  class File extends Entry { async copy(to) { copyFileSync(this.path, to.path); } }
  class Directory extends Entry {
    create() { mkdirSync(this.path); }
    list() { return readdirSync(this.path, { withFileTypes: true }).map(entry => new (entry.isDirectory() ? Directory : File)(this, entry.name)); }
  }
  const mocks = {
    '@react-native-async-storage/async-storage': { getItem: async () => { throw new Error('Row too big'); } },
    'expo-crypto': { randomUUID: () => 'new' },
    'expo-file-system': { File, Directory, Paths: { document: { parentDirectory: dir }, cache: new Directory(cache) } },
    'expo-sqlite': { openDatabaseAsync: async (name, _options, folder) => {
      const db = nodeDatabase(path.join(folder, name));
      return { getAllAsync: db.all, closeAsync: async () => db.close() };
    } },
    'react-native': { Platform: { OS: 'android' } },
  };
  const source = esbuild.buildSync({ entryPoints: [path.resolve(__dirname, '../src/platform/legacyStorage.ts')], bundle: true,
    platform: 'node', format: 'cjs', write: false, external: Object.keys(mocks) }).outputFiles[0].text;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', source)(name => mocks[name] ?? require(name), module, module.exports);
  return { dir, cache, undeletable, Directory, legacyStorage: module.exports.legacyStorage };
}

test('recovery first deletes the copies that an interrupted one left', async t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const h = platformFixture();
  t.after(() => rmSync(h.dir, { recursive: true, force: true }));
  for (const folder of ['legacy-1', 'legacy-2', 'legacy-3', 'other']) {
    mkdirSync(path.join(h.cache, folder));
    writeFileSync(path.join(h.cache, folder, 'RKStorage'), 'old');
  }
  h.undeletable.add('legacy-1');
  // Before the new copy is made, as there may be no room for two.
  const { create } = h.Directory.prototype;
  let before;
  h.Directory.prototype.create = function () { before = readdirSync(h.cache).sort(); create.call(this); };
  assert.equal(await h.legacyStorage.getItem('big'), 'big value');
  assert.deepEqual(before, ['legacy-1', 'other']);
  assert.deepEqual(readdirSync(h.cache).sort(), ['legacy-1', 'other']);
  assert.deepEqual(warn.mock.calls.map(({ arguments: [, reason] }) => reason.message), ['busy']);

  h.Directory.prototype.list = () => { throw new Error('no list'); };
  assert.equal(await h.legacyStorage.getItem('big'), 'big value');
});

test('the first error is reported when recovery is unavailable, fails or finds nothing', async t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const broken = new Error('Row too big');
  const storage = { getAllKeys: async () => [], getItem: async () => { throw broken; } };
  for (const recover of [undefined, async () => { throw new Error('no copy'); }, async () => null]) {
    await assert.rejects(withRecovery(storage, recover).getItem('big'), error => error === broken);
  }
  assert.deepEqual(warn.mock.calls.map(({ arguments: [, reason] }) => reason.message), ['no copy']);
});
