const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { createRequire } = require('node:module');
const webRequire = createRequire(path.resolve(__dirname, '../package.json'));
const root = path.resolve(__dirname, '../src');
const emptyPending = { folderIds: [], setIds: [], cardIds: [], deletedFolderIds: [], deletedSetIds: [], deletedCardIds: [] };
const card = { termRichText: 'old', definitionRichText: 'answer' };
const seed = { card, data: () => ({ folders: [], sets: [{id:'s1',title:'set',createdAt:1,updatedAt:1}],
  cards: ['c1','c2'].map(id => ({...card,id,setId:'s1'})) }) };
seed.snapshot = () => ({ ...seed.data(), pendingSync: emptyPending, pendingVersions: {}, mutationRevision: 0 });

const locksByStorage = new WeakMap();
function locksFor(storage) {
  if (!locksByStorage.has(storage)) {
    const tails = new Map();
    locksByStorage.set(storage, { request(name, work) {
      const next = (tails.get(name) || Promise.resolve()).then(work);
      tails.set(name, next.catch(() => {}));
      return next;
    } });
  }
  return locksByStorage.get(storage);
}
function createHarness(service = {}, storage = new Map(), overrides = {}) {
  const navigator = { onLine: true, locks: locksFor(storage) };
  const localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key,value) => storage.set(key,value), removeItem: key => storage.delete(key) };
  const transport = { commitChanges: async () => {}, fetchAllData: async () => { throw Error('No server response configured'); }, sortCardsByOrder: cards => [...cards].sort((a,b)=>(a.order??0)-(b.order??0)), ...service };
  const mocks = {
    [path.join(root,'lib/firebase.ts')]: {isFirebaseConfigured:true,auth:{},googleProvider:{}},
    [path.join(root,'services/flashcardService.ts')]: {flashcardService:transport,sortCardsByOrder:transport.sortCardsByOrder},
    [path.join(root,'services/storageService.ts')]: {extractAllFirebaseImageUrlsFromCard:()=>[],deleteImagesByUrls:async()=>{}},
    'firebase/auth': {signInWithPopup:async()=>{},signOut:async()=>{}},
    ...overrides,
  };
  const cache = new Map();
  const window = { addEventListener() {}, removeEventListener() {} };
  const context = vm.createContext({console, window, navigator, localStorage, TextEncoder, atob, Date, crypto:require('node:crypto').webcrypto, setTimeout,clearTimeout});
  function load(file) {
    if (mocks[file]) return mocks[file];
    if (cache.has(file)) return cache.get(file).exports;
    const module = {exports:{}}; cache.set(file,module);
    const source = ts.transpileModule(fs.readFileSync(file,'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}}).outputText;
    const localRequire = id => {
      if (mocks[id]) return mocks[id];
      // Workspace packages ship TypeScript sources; transpile them like app files.
      const workspace = id.match(/^@flashcards\/([^/]+)$/);
      if (workspace) return load(path.resolve(__dirname, '../../../packages', workspace[1], 'src/index.ts'));
      if (!id.startsWith('.')) return (file.startsWith(root) ? webRequire : createRequire(file))(id);
      let target = path.resolve(path.dirname(file),id);
      if (target.endsWith('.ts')) return load(target);
      for (const suffix of ['.ts','.tsx','/index.ts']) if (fs.existsSync(target+suffix)) return load(target+suffix);
      throw Error(`Cannot resolve ${id} from ${file}`);
    };
    vm.runInContext(`(function(require,module,exports){${source}\n})`,context,{filename:file})(localRequire,module,module.exports);
    return module.exports;
  }
  const store = load(path.join(root,'store/useFlashcardStore.ts')).useFlashcardStore;
  return {store,storage,localStorage,navigator,window,load,root,context};
}
const deferred = () => { let resolve; const promise = new Promise(r=>{resolve=r}); return {promise,resolve}; };
const tick = () => new Promise(resolve=>setImmediate(resolve));
module.exports = {createHarness,seed,deferred,tick};
