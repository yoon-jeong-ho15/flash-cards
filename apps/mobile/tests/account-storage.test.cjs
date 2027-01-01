const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { load, nodeFiles, nodeDatabase, tick, accountKey } = require('./helpers.cjs');

const { createAccountStorage } = load('core/accountStorage.ts');
const { createImageFiles } = load('core/imageFiles.ts');
const { reuseItems } = load('core/reuseItems.ts');

const unreadable = '기기에 저장된 데이터를 읽을 수 없습니다. 저장소를 확인한 뒤 다시 시도해 주세요.';
const sha256 = async bytes => createHash('sha256').update(bytes).digest('hex');
const noLegacy = { getItem: async () => null, getAllKeys: async () => [] };
const empty = { folders: [], sets: [], cards: [], imageNames: {}, cardConflicts: {}, revision: 0, outbox: {}, preferences: {} };
const memory = { stability: 3, difficulty: 5, due: 2000, lastReview: 1000, reps: 1, lapses: 0 };
const folder = (id, createdAt = 1) => ({ id, title: id, createdAt });
const set = id => ({ id, title: id, description: '', folderId: null, cardCount: 0, createdAt: 1, updatedAt: 1 });
const card = (id, fields = {}) => ({ id, setId: 's1', termRichText: `<p>${id}</p>`, definitionRichText: '<p>답</p>', order: 0, ...fields });
const op = (kind, id, revision = 1) => ({ kind, id, revision, deleted: false });
const draft = (fields = {}) => ({ title: '초안', description: '', folderId: null, savedAt: 1, cards: [{ termRichText: '<p>q</p>', definitionRichText: '<p>a</p>', ...fields }] });
const draftKey = (uid, rest = 'new:root') => `${accountKey(uid)}:draft:${rest}`;
const dataUrl = text => `data:image/png;base64,${Buffer.from(text).toString('base64')}`;
const nameOf = text => `${createHash('sha256').update(text).digest('hex')}.png`;
const tableOf = ([sql]) => sql.match(/(?:INTO|FROM|UPDATE) (\w+)/)[1];

function setup(db = nodeDatabase(), legacy = noLegacy) {
  const port = nodeFiles();
  const images = createImageFiles(port, sha256);
  const reopen = () => createAccountStorage({ open: async () => db, images, legacy });
  return { db, port, images, reopen, storage: reopen() };
}
/** Fills an account and returns what it holds. */
async function seed(storage, uid, fields) {
  const { snapshot } = await storage.load(uid);
  const next = { ...snapshot, ...fields };
  await storage.save(uid, snapshot, next);
  return next;
}
const full = () => ({
  folders: [folder('f1'), folder('f2', 2)],
  sets: [set('s1'), set('s2')],
  cards: [card('c1'), card('c2', { memory, familiarity: 50, familiarityAt: 1000 })],
  outbox: { 'cards:c1': op('cards', 'c1'), 'sets:s1': op('sets', 's1') },
  cardConflicts: { c1: card('c1', { order: 3 }), c2: card('c2') },
  imageNames: { 'https://x/1': nameOf('1'), 'https://x/2': nameOf('2') },
  revision: 4,
  preferences: { setSort: 'name-asc', studyLog: { devices: {} } },
});

test('a new account starts empty and stays that way when opened again', async () => {
  const { storage, reopen } = setup();
  assert.deepEqual(await storage.load('a'), { snapshot: empty, skippedDrafts: 0 });
  assert.deepEqual(await reopen().load('a'), { snapshot: empty, skippedDrafts: 0 });
});

test('data in the old storage never turns into an empty account', async () => {
  const keys = [];
  const legacy = { ...noLegacy, getItem: async key => { keys.push(key); return ''; } };
  const { storage, db } = setup(undefined, legacy);
  await assert.rejects(storage.load('a'));
  assert.deepEqual(keys, [accountKey('a')]);
  assert.deepEqual(await db.all('SELECT * FROM accounts'), []);
});

test('one answer among 2,000 cards writes the card, its operation and the account only', async () => {
  const { db, storage, reopen } = setup();
  const ids = Array.from({ length: 2000 }, (_, i) => `c${i}`).sort();
  const before = await seed(storage, 'a', { cards: ids.map(id => card(id)), outbox: { 'cards:c1': op('cards', 'c1') }, revision: 1 });
  const after = {
    ...before,
    cards: before.cards.map(item => item.id === 'c7' ? { ...item, familiarity: 100, familiarityAt: 1000, memory } : item),
    outbox: { ...before.outbox, 'cards:c7': { ...op('cards', 'c7', 2), learnedOnly: true } },
    revision: 2,
    preferences: { lastStudiedSetId: 's1' },
  };
  db.log.length = 0;
  await storage.save('a', before, after);
  assert.deepEqual(db.log.map(tableOf).sort(), ['accounts', 'items', 'outbox']);
  assert.deepEqual((await reopen().load('a')).snapshot, after);
  db.log.length = 0;
  await storage.save('a', after, { ...after });
  assert.deepEqual(db.log, []);
});

test('added, changed and removed entries of every kind are there after opening again', async () => {
  const { storage, reopen } = setup();
  const before = await seed(storage, 'a', full());
  assert.deepEqual((await reopen().load('a')).snapshot, before);
  const after = {
    folders: [{ ...before.folders[0], title: '새 이름' }, folder('f3', 3)],
    sets: [{ ...before.sets[0], title: '새 이름' }, set('s3')],
    cards: [{ ...before.cards[0], termRichText: '<p>고침</p>' }, card('c3')],
    outbox: { 'cards:c1': op('cards', 'c1', 5), 'cards:c3': op('cards', 'c3', 5) },
    cardConflicts: { c1: card('c1', { order: 4 }), c3: card('c3') },
    imageNames: { 'https://x/1': nameOf('9'), 'https://x/3': nameOf('3') },
    revision: 5,
    preferences: {},
  };
  await storage.save('a', before, after);
  assert.deepEqual((await reopen().load('a')).snapshot, after);
});

test('the guest and each account see only their own data', async () => {
  const { storage, reopen } = setup();
  const saved = {};
  for (const uid of [undefined, 'a', 'b']) {
    saved[uid] = await seed(storage, uid, { ...full(), cards: [card('c1', { termRichText: `<p>${uid}</p>` })] });
    await storage.writeDraft(draftKey(uid), draft({ termRichText: `<p>${uid}</p>` }));
  }
  await storage.save('a', saved.a, { ...empty, revision: 9 });
  await storage.removeDraft(draftKey('a'));
  assert.deepEqual((await reopen().load('a')).snapshot, { ...empty, revision: 9 });
  assert.equal(await reopen().readDraft(draftKey('a')), null);
  for (const uid of [undefined, 'b']) {
    assert.deepEqual((await reopen().load(uid)).snapshot, saved[uid]);
    assert.equal((await reopen().readDraft(draftKey(uid))).cards[0].termRichText, `<p>${uid}</p>`);
  }
});

test('a save that fails partway changes nothing, and the next one succeeds', async () => {
  const { db, storage, reopen } = setup();
  const before = await seed(storage, 'a', full());
  const after = { ...before, cards: [card('c9')], outbox: { 'cards:c9': op('cards', 'c9', 5) }, revision: 5, preferences: {} };
  const { run } = db;
  let wroteItems = false;
  db.run = async (sql, params) => {
    if (/ items /.test(sql)) wroteItems = true;
    if (/ outbox /.test(sql)) throw new Error('disk full');
    return run(sql, params);
  };
  await assert.rejects(storage.save('a', before, after), /disk full/);
  assert.equal(wroteItems, true);
  assert.deepEqual((await reopen().load('a')).snapshot, before);
  db.run = run;
  await storage.save('a', before, after);
  assert.deepEqual((await reopen().load('a')).snapshot, after);
});

test('saving an account that was never loaded is refused', async () => {
  const { db, storage } = setup();
  await assert.rejects(storage.save('a', empty, { ...empty, ...full() }));
  assert.deepEqual(await db.all('SELECT * FROM items'), []);
  assert.deepEqual((await storage.load('a')).snapshot, empty);
});

test('calls made together run one after another', async () => {
  const { db, storage, reopen } = setup();
  const first = await seed(storage, 'a', full());
  await storage.writeDraft(draftKey('a'), draft());
  let inTransaction = false;
  const { transaction, all } = db;
  db.transaction = work => transaction(async () => {
    inTransaction = true;
    try { await tick(); return await work(); } finally { await tick(); inTransaction = false; }
  });
  const draftReads = [];
  db.all = (sql, params) => { if (/ drafts /.test(sql)) draftReads.push(inTransaction); return all(sql, params); };
  const second = { ...first, cards: [...first.cards, card('c3')], revision: 5 };
  const third = { ...second, cards: [...second.cards, card('c4')], revision: 6 };
  const [, , read] = await Promise.all([storage.save('a', first, second), storage.save('a', second, third), storage.readDraft(draftKey('a'))]);
  assert.deepEqual(read, draft());
  assert.deepEqual(draftReads, [false]);
  assert.deepEqual((await reopen().load('a')).snapshot, third);
});

test('one broken row fails the whole account', async () => {
  const breaks = [
    "UPDATE items SET body = '{broken' WHERE id = 'c1'",
    "UPDATE items SET body = 'null' WHERE id = 'f1'",
    "UPDATE outbox SET body = '{broken' WHERE key = 'cards:c1'",
    "UPDATE card_conflicts SET body = '{broken' WHERE id = 'c1'",
    "UPDATE accounts SET preferences = '{broken'",
  ];
  for (const sql of breaks) {
    const { db, storage, reopen } = setup();
    await seed(storage, 'a', full());
    await db.exec(sql);
    await assert.rejects(reopen().load('a'), { message: unreadable }, sql);
  }
});

test('a card with a broken memory loses only the memory', async () => {
  const { db, storage, reopen } = setup();
  const before = await seed(storage, 'a', { cards: [card('c1'), card('c2')] });
  await db.run('UPDATE items SET body = ? WHERE id = ?', [JSON.stringify({ ...card('c1'), memory: { stability: 'x' } }), 'c1']);
  assert.deepEqual((await reopen().load('a')).snapshot, before);
});

test('data saved by a newer app is refused and left alone', async () => {
  const { db, storage } = setup();
  await db.exec('PRAGMA user_version = 2');
  for (let i = 0; i < 2; i++) await assert.rejects(storage.load('a'), { message: '이 자료는 더 새로운 앱에서 저장되었습니다. 앱을 업데이트해 주세요.' });
  assert.deepEqual(await db.all('SELECT name FROM sqlite_master'), []);
  assert.equal((await db.all('PRAGMA user_version'))[0].user_version, 2);
});

test('a failed open is tried again by the next call', async () => {
  const { db, images } = setup();
  let opened = 0;
  const storage = createAccountStorage({ open: async () => { if (!opened++) throw new Error('locked'); return db; }, images, legacy: noLegacy });
  await assert.rejects(storage.load('a'), /locked/);
  assert.deepEqual((await storage.load('a')).snapshot, empty);
  await storage.load('b');
  assert.equal(opened, 2);
});

test('tables that could not all be created are created by the next call', async () => {
  const { db, storage } = setup();
  const { exec } = db;
  db.exec = async sql => { if (/user_version = /.test(sql)) throw new Error('disk full'); return exec(sql); };
  await assert.rejects(storage.load('a'), /disk full/);
  assert.deepEqual(await db.all('SELECT name FROM sqlite_master'), []);
  db.exec = exec;
  assert.deepEqual((await storage.load('a')).snapshot, empty);
});

test('a database file is opened for durable writes and read by a later connection', async () => {
  const file = path.join(nodeFiles().dir, 'flashcards.db');
  const first = nodeDatabase(file);
  const { storage } = setup(first);
  const saved = await seed(storage, 'a', full());
  assert.equal((await first.all('PRAGMA journal_mode'))[0].journal_mode, 'wal');
  assert.equal((await first.all('PRAGMA synchronous'))[0].synchronous, 2);
  assert.equal((await first.all('PRAGMA user_version'))[0].user_version, 1);
  first.close();
  const second = nodeDatabase(file);
  assert.deepEqual((await setup(second).storage.load('a')).snapshot, saved);
  second.close();
});

test('folders load by creation time and then id, sets and cards by id', async () => {
  const { storage, reopen } = setup();
  await seed(storage, 'a', {
    folders: [folder('a', 3), folder('c', 1), folder('b', 1)], sets: [set('s2'), set('s1')], cards: [card('c2'), card('c10'), card('c1')],
  });
  const { snapshot } = await reopen().load('a');
  const ids = kind => snapshot[kind].map(item => item.id);
  assert.deepEqual([ids('folders'), ids('sets'), ids('cards')], [['b', 'c', 'a'], ['s1', 's2'], ['c1', 'c10', 'c2']]);
});

test('a draft is stored with its pictures as files of its own account', async () => {
  for (const uid of [undefined, 'a']) {
    const { db, images, storage, reopen } = setup();
    const key = draftKey(uid, 's1');
    await storage.load(uid);
    assert.equal(await storage.readDraft(key), null);
    await storage.writeDraft(key, draft({ frontImageUrl: dataUrl('1'), termRichText: `<p>q</p><img src="${dataUrl('2')}">` }));
    const [{ body }] = await db.all('SELECT body FROM drafts');
    assert.doesNotMatch(body, /data:image\//);
    assert.match(body, /local-image:/);
    const saved = await reopen().readDraft(key);
    assert.deepEqual(saved, draft({ frontImageUrl: `local-image:${nameOf('1')}`, termRichText: `<p>q</p><img src="local-image:${nameOf('2')}">` }));
    assert.equal(await images.readDataUrl(uid, nameOf('2')), dataUrl('2'));
    await storage.writeDraft(key, draft());
    assert.deepEqual(await storage.readDraft(key), draft());
    await storage.removeDraft(key);
    assert.equal(await reopen().readDraft(key), null);
  }
});

test('a draft whose key names no account is refused', async () => {
  const { storage } = setup();
  await assert.rejects(storage.writeDraft('other:draft:s1', draft()));
  await assert.rejects(storage.writeDraft(accountKey('a'), draft()));
});

test('a draft removed right after it was written stays removed', async () => {
  const { storage } = setup();
  await storage.load('a');
  await Promise.all([storage.writeDraft(draftKey('a'), draft({ frontImageUrl: dataUrl('1') })), storage.removeDraft(draftKey('a'))]);
  assert.equal(await storage.readDraft(draftKey('a')), null);
});

/** Six old picture files: used by a card, a conflict, a draft by its address and by its name, a used address, and by nothing. */
async function withImages() {
  const all = setup();
  const { images, port, storage } = all;
  const long = new Date(Date.now() - 25 * 60 * 60 * 1000);
  for (const text of ['card', 'conflict', 'draft', 'draft file', 'remote', 'unused']) {
    await images.saveDataUrl('a', dataUrl(text));
    await fs.utimes(path.join(port.dir, 'user-a', nameOf(text)), long, long);
  }
  const snapshot = await seed(storage, 'a', {
    cards: [card('c1', { frontImageUrl: `local-image:${nameOf('card')}`, termRichText: '<img src="https://x/used">' })],
    cardConflicts: { c1: card('c1', { definitionRichText: `<img src="local-image:${nameOf('conflict')}">` }) },
    imageNames: { 'https://x/used': nameOf('remote'), 'https://x/draft': nameOf('draft'), 'https://x/unused': nameOf('unused') },
  });
  await storage.writeDraft(draftKey('a'), draft({ backImageUrl: 'https://x/draft', frontImageUrl: `local-image:${nameOf('draft file')}` }));
  return { ...all, snapshot, files: async () => (await port.list('user-a')).map(file => file.name).sort() };
}
const kept = ['card', 'conflict', 'draft', 'draft file', 'remote'].map(nameOf).sort();

test('cleaning keeps pictures of cards, conflicts and drafts and removes the rest', async () => {
  const { storage, reopen, snapshot, files } = await withImages();
  const names = await storage.cleanImages('a', snapshot);
  assert.deepEqual(names, { 'https://x/used': nameOf('remote'), 'https://x/draft': nameOf('draft') });
  assert.deepEqual(await files(), kept);
  assert.deepEqual((await reopen().load('a')).snapshot, { ...snapshot, imageNames: names });
});

test('cleaning drops the address of a picture whose file is gone, and only that', async () => {
  const { port, storage, reopen, snapshot } = await withImages();
  await port.remove(`user-a/${nameOf('remote')}`);
  const names = await storage.cleanImages('a', snapshot);
  assert.deepEqual(names, { 'https://x/draft': nameOf('draft') });
  assert.deepEqual((await reopen().load('a')).snapshot, { ...snapshot, imageNames: names });
});

test('an address stays while a card still names the lost file, as its upload needs the address', async () => {
  const { port, storage, snapshot } = await withImages();
  await port.remove(`user-a/${nameOf('remote')}`);
  const cards = [...snapshot.cards, card('c8', { frontImageUrl: `local-image:${nameOf('remote')}` })];
  const names = await storage.cleanImages('a', { ...snapshot, cards });
  assert.equal(names['https://x/used'], nameOf('remote'));
});

test('cleaning drops nothing when the files cannot be listed', async t => {
  const { port, storage, reopen, snapshot, files } = await withImages();
  const warn = t.mock.method(console, 'warn', () => {});
  const { list } = port;
  port.list = async () => { throw new Error('busy'); };
  assert.equal(await storage.cleanImages('a', snapshot), snapshot.imageNames);
  port.list = list;
  assert.equal((await files()).length, 6);
  assert.deepEqual((await reopen().load('a')).snapshot, snapshot);
  assert.match(String(warn.mock.calls[0].arguments[1]), /busy/);
});

test('cleaning is skipped while a draft cannot be read', async () => {
  for (const body of ['{broken', 'null', '{}']) {
    const { db, storage, reopen, snapshot, files } = await withImages();
    await db.run('INSERT INTO drafts (account, key, body) VALUES (?, ?, ?)', ['user:a', draftKey('a', 's9'), body]);
    assert.equal(await storage.cleanImages('a', snapshot), snapshot.imageNames);
    assert.equal((await files()).length, 6);
    assert.deepEqual((await reopen().load('a')).snapshot, snapshot);
  }
});

test('cleaning rejects when the drafts cannot be queried', async () => {
  const { db, storage, snapshot, files } = await withImages();
  const { all } = db;
  db.all = async (sql, params) => { if (/ drafts /.test(sql)) throw new Error('disk error'); return all(sql, params); };
  await assert.rejects(storage.cleanImages('a', snapshot), /disk error/);
  assert.equal((await files()).length, 6);
});

test('the returned addresses match the database even if a file cannot be removed', async () => {
  const { port, storage, reopen, snapshot } = await withImages();
  port.remove = async () => { throw new Error('busy'); };
  const { warn } = console;
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  const names = await storage.cleanImages('a', snapshot).finally(() => { console.warn = warn; });
  assert.deepEqual((await reopen().load('a')).snapshot.imageNames, names);
  assert.equal(names['https://x/unused'], undefined);
  assert.equal(warnings.length, 1); assert.match(String(warnings[0][1]), /busy/);
});

test('reuseItems keeps the old object when only field order or undefined fields differ', () => {
  const before = [card('c1', { memory }), card('c2')];
  const { id, ...rest } = structuredClone(before[0]);
  const same = [{ ...rest, id, imageUrl: undefined }, structuredClone(before[1])];
  assert.equal(reuseItems(before, same), before);
  const reordered = reuseItems(before, [same[1], same[0]]);
  assert.equal(reordered[0], before[1]);
  assert.equal(reordered[1], before[0]);
  assert.notEqual(reuseItems(before, [same[0]]), before);
});

test('reuseItems takes the new object when a value differs', () => {
  const before = [card('c1', { memory }), card('c2')];
  const changed = card('c1', { memory: { ...memory, stability: 3.5 } });
  const after = reuseItems(before, [changed, structuredClone(before[1]), card('c3')]);
  assert.equal(after[0], changed);
  assert.equal(after[1], before[1]);
  assert.equal(after.length, 3);
});

test('an empty list and an empty object are different values', () => {
  const before = [card('c1', { extra: [] })];
  const after = [card('c1', { extra: {} })];
  assert.equal(reuseItems(before, after)[0], after[0]);
  assert.equal(reuseItems(after, before)[0], before[0]);
  assert.equal(reuseItems(before, structuredClone(before)), before);
});
