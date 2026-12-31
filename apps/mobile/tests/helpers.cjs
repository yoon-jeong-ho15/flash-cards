const path = require('node:path');
const esbuild = require('esbuild');
const { createRequire } = require('node:module');
const fs = require('node:fs/promises');
const os = require('node:os');
const { mkdtempSync } = require('node:fs');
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
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const tick = () => new Promise(resolve => setImmediate(resolve));
const user = uid => ({ uid, displayName: uid, email: null, photoURL: null });
function harness(transport = {}, map = new Map()) {
  let count = 0;
  const storage = { getItem: async key => map.get(key) ?? null, setItem: async (key, value) => { map.set(key, value); }, removeItem: async key => { map.delete(key); } };
  const cloud = { available: false, push: async () => {}, pull: async () => ({ folders: [], sets: [], cards: [] }), ...transport };
  return { store: new FlashcardStore(storage, cloud, () => String(++count)), storage, cloud, map };
}
const item = (term = '질문') => ({ termRichText: `<p>${term}</p>`, definitionRichText: '<p>답</p>' });
/** FilePort over a temporary folder. Port paths are relative to its root. */
function nodeFiles() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'flash-cards-'));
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
    remove: file => fs.rm(at(file)),
    list: async folder => {
      const names = await fs.readdir(at(folder)).catch(error => { if (error.code === 'ENOENT') return []; throw error; });
      return Promise.all(names.map(async name => ({ name, modified: (await fs.stat(at(`${folder}/${name}`))).mtimeMs })));
    },
  };
}
/** Database over node:sqlite. `log` keeps every run as [sql, params]. */
function nodeDatabase(file = ':memory:') {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file);
  const log = [];
  return {
    log,
    close: () => db.close(),
    exec: async sql => { db.exec(sql); },
    run: async (sql, params) => { log.push([sql, params]); db.prepare(sql).run(...params); },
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
