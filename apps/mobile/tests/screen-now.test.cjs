const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');

// Bundle a hook with its React, navigation and sibling UI modules replaced by stubs.
const STUBS = /(^react$|^react-native$|^@react-navigation\/native$|\/kit$|\/useActiveLibrary$|platform\/runtime$)/;
async function bundle(file) {
  const plugin = { name: 'stubs', setup(build) {
    build.onResolve({ filter: STUBS }, args => ({ path: args.path, namespace: 'stub' }));
    build.onLoad({ filter: /.*/, namespace: 'stub' }, args => ({ contents: `module.exports = globalThis.__stubs[${JSON.stringify(args.path)}] ?? globalThis.__stubs[${JSON.stringify(args.path.split('/').pop())}];`, loader: 'js' }));
  } };
  return (await esbuild.build({ entryPoints: [path.resolve(__dirname, '../src', file)], bundle: true, platform: 'node', format: 'cjs', write: false, plugins: [plugin] })).outputFiles[0].text;
}
const compile = text => { const module = { exports: {} }; new Function('require', 'module', 'exports', text)(require, module, module.exports); return module.exports; };

// A deterministic hook scheduler: effects run after every render, and state changes re-render.
function scheduler() {
  const slots = []; let cursor = 0; let dirty = false; let effects = [];
  const changed = (a, b) => !a || a.length !== b.length || a.some((x, i) => !Object.is(x, b[i]));
  const react = {
    useState(initial) { const i = cursor++; if (!slots[i]) slots[i] = { value: typeof initial === 'function' ? initial() : initial };
      return [slots[i].value, next => { const value = typeof next === 'function' ? next(slots[i].value) : next; if (!Object.is(value, slots[i].value)) { slots[i].value = value; dirty = true; } }]; },
    useRef(value) { const i = cursor++; return slots[i] ??= { current: value }; },
    useMemo(make, deps) { const i = cursor++; if (changed(slots[i]?.deps, deps)) slots[i] = { deps, value: make() }; return slots[i].value; },
    useCallback(fn, deps) { return react.useMemo(() => fn, deps); },
    useEffect(effect, deps) { const i = cursor++; if (changed(slots[i]?.deps, deps)) effects.push(() => { slots[i]?.cleanup?.(); slots[i] = { deps, cleanup: effect() }; }); },
  };
  const render = fn => { let result; let count = 0; do { dirty = false; cursor = 0; effects = []; result = fn(); effects.forEach(run => run()); if (++count > 20) throw Error('Render loop'); } while (dirty); return result; };
  return { react, render };
}

async function screenNowFixture() {
  const { react, render } = scheduler();
  const appListeners = []; let focusCallback;
  let clock = 1000;
  globalThis.__stubs = {
    react,
    'react-native': { AppState: { addEventListener: (_event, listener) => { appListeners.push(listener); return { remove() { appListeners.splice(appListeners.indexOf(listener), 1); } }; } } },
    '@react-navigation/native': { useFocusEffect: callback => react.useEffect(() => { focusCallback = callback; return callback(); }, [callback]) },
  };
  const { useScreenNow } = compile(await bundle('ui/useScreenNow.ts'));
  const realNow = Date.now;
  Date.now = () => clock;
  return { render: () => render(() => useScreenNow()), restore: () => { Date.now = realNow; },
    advance: ms => { clock += ms; }, appListeners, focus: () => focusCallback() };
}

test('useScreenNow keeps one value across renders and moves on at foreground or refocus', async () => {
  const h = await screenNowFixture();
  try {
  const first = h.render();
  h.advance(5000);
  assert.equal(h.render(), first);
  assert.equal(h.render(), first);
  h.appListeners.forEach(listener => listener('background'));
  assert.equal(h.render(), first);
  h.appListeners.forEach(listener => listener('active'));
  const second = h.render();
  assert.equal(second, first + 5000);
  h.advance(3000);
  h.focus();
  assert.equal(h.render(), second + 3000);
  } finally { h.restore(); }
});

test('useTodayPicks discards an old-shape preferences.today and picks again', async () => {
  const { react, render } = scheduler();
  const day = new Date();
  const old = { day: `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`, bundles: { weak: ['x'], stale: [], new: [], polish: [] }, done: ['weak'] };
  const dueCard = { id: 'a', setId: 's1', termRichText: 'a', definitionRichText: 'a', memory: { stability: 5, difficulty: 5, due: Date.now() - 86400000, lastReview: Date.now() - 5 * 86400000, reps: 2, lapses: 0 } };
  const state = { ready: true, preferences: { today: old } };
  const saves = [];
  globalThis.__stubs = {
    react,
    'react-native': { AppState: { addEventListener: () => ({ remove() {} }) } },
    '@react-navigation/native': {},
    kit: { showError() {} },
    useActiveLibrary: { useActiveLibrary: () => ({ cards: [dueCard] }) },
    runtime: { useStore: () => state, store: { setPreferences: async patch => { saves.push(patch); }, getState: () => state } },
  };
  const { useTodayPicks } = compile(await bundle('ui/useTodayPicks.ts'));
  const { picks } = render(() => useTodayPicks());
  assert.deepEqual(JSON.parse(JSON.stringify(picks.bundles)), { choice: ['a'], list: [], new: [], weak: [] });
  assert.deepEqual(picks.done, []);
  assert.equal(saves.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(saves[0].today.bundles)), { choice: ['a'], list: [], new: [], weak: [] });
});
