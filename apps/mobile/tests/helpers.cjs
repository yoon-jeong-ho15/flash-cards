const path = require('node:path');
const esbuild = require('esbuild');
const { createRequire } = require('node:module');
const fs = require('node:fs/promises');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { mkdtempSync, rmSync } = require('node:fs');
const { pathToFileURL, fileURLToPath } = require('node:url');
const localRequire = createRequire(path.resolve(__dirname, '../package.json'));
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const source = esbuild.buildSync({ entryPoints: [path.resolve(__dirname, '../src', file)], bundle: true, platform: 'node', format: 'cjs', write: false }).outputFiles[0].text;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', source)(localRequire, module, module.exports);
  cache.set(file, module.exports);
  return module.exports;
}
const { FlashcardStore } = load('core/store.ts');
const { emptySnapshot, accountKey } = load('core/types.ts');
const { createAccountStorage } = load('core/accountStorage.ts');
const { createImageFiles } = load('core/imageFiles.ts');
const sha256 = async bytes => createHash('sha256').update(bytes).digest('hex');
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const tick = () => new Promise(resolve => setImmediate(resolve));
const user = uid => ({ uid, displayName: uid, email: null, photoURL: null });
/** One device per `map`, which holds its old AsyncStorage values: a second harness on it is the app after a restart. */
const devices = new WeakMap();
function harness(transport = {}, map = new Map()) {
  let count = 0;
  if (!devices.has(map)) devices.set(map, { db: nodeDatabase(), port: nodeFiles() });
  const { db, port } = devices.get(map);
  const images = createImageFiles(port, sha256);
  const legacy = { getItem: async key => map.get(key) ?? null, getAllKeys: async () => [...map.keys()] };
  const storage = createAccountStorage({ open: async () => db, images, legacy });
  const cloud = { available: false, push: async () => {}, pull: async () => ({ folders: [], sets: [], cards: [] }), ...transport };
  return { store: new FlashcardStore(storage, images, cloud, () => String(++count)), storage, images, cloud, map, db, port, durable: uid => durable(db, uid) };
}
/** What the database holds for the account, read past the storage. Null before its first load. */
function durable(db, uid) {
  if (!db.rows("SELECT 1 FROM sqlite_master WHERE name = 'accounts'").length) return null;
  const account = uid ? `user:${uid}` : 'guest';
  const [row] = db.rows('SELECT revision, preferences FROM accounts WHERE account = ?', [account]);
  if (!row) return null;
  const items = kind => db.rows('SELECT body FROM items WHERE account = ? AND kind = ? ORDER BY id', [account, kind]).map(({ body }) => JSON.parse(body));
  const record = (table, key, value, read) => Object.fromEntries(
    db.rows(`SELECT ${key} AS key, ${value} AS value FROM ${table} WHERE account = ? ORDER BY ${key}`, [account]).map(entry => [entry.key, read(entry.value)]));
  return { folders: items('folders'), sets: items('sets'), cards: items('cards'),
    imageNames: record('image_urls', 'url', 'name', name => name), cardConflicts: record('card_conflicts', 'id', 'body', JSON.parse),
    outbox: record('outbox', 'key', 'body', JSON.parse), revision: row.revision, preferences: JSON.parse(row.preferences) };
}
const item = (term = '질문') => ({ termRichText: `<p>${term}</p>`, definitionRichText: '<p>답</p>' });
const folders = [];
process.on('exit', () => folders.forEach(dir => rmSync(dir, { recursive: true, force: true })));
/** FilePort over a temporary folder. Port paths are relative to its root. */
function nodeFiles() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'flash-cards-'));
  folders.push(dir);
  const at = file => path.join(dir, file);
  const parent = async file => { await fs.mkdir(path.dirname(at(file)), { recursive: true }); return at(file); };
  return {
    dir,
    root: pathToFileURL(dir).href,
    write: async (file, bytes) => fs.writeFile(await parent(file), bytes),
    copy: async (from, file) => fs.copyFile(fileURLToPath(from), await parent(file)),
    move: async (from, to) => fs.rename(at(from), await parent(to)),
    read: async file => new Uint8Array(await fs.readFile(at(file))),
    readBase64: file => fs.readFile(at(file), 'base64'),
    exists: file => fs.access(at(file)).then(() => true, () => false),
    size: async file => (await fs.stat(at(file))).size,
    remove: file => fs.rm(at(file)),
    list: async folder => {
      const names = await fs.readdir(at(folder)).catch(error => { if (error.code === 'ENOENT') return []; throw error; });
      return Promise.all(names.map(async name => {
        const { mtimeMs, size } = await fs.stat(at(`${folder}/${name}`));
        return { name, modified: mtimeMs, size };
      }));
    },
  };
}
/** Database over node:sqlite. `log` keeps every run as [sql, params]; `rows` reads at once. */
function nodeDatabase(file = ':memory:') {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file);
  const log = [];
  return {
    log,
    close: () => db.close(),
    exec: async sql => { db.exec(sql); },
    run: async (sql, params) => { log.push([sql, params]); db.prepare(sql).run(...params); },
    rows: (sql, params = []) => db.prepare(sql).all(...params),
    all: async (sql, params = []) => db.prepare(sql).all(...params),
    transaction: async work => {
      db.exec('BEGIN');
      try {
        const result = await work();
        db.exec('COMMIT');
        return result;
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
}
module.exports = { load, nodeFiles, nodeDatabase, harness, item, deferred, tick, user, accountKey, emptySnapshot };
