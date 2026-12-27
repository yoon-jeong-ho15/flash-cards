const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');

// Bundle a hook with its React, navigation and sibling UI modules replaced by stubs.
const STUBS = /(^react$|^react-native$|^@react-navigation\/native$|\/(?:kit|theme|Typography|Icon)$|\/useActiveLibrary$|platform\/runtime$)/;
async function bundle(file) {
  const plugin = { name: 'stubs', setup(build) {
    build.onResolve({ filter: STUBS }, args => ({ path: args.path, namespace: 'stub' }));
    build.onLoad({ filter: /.*/, namespace: 'stub' }, args => ({ contents: `module.exports = globalThis.__stubs[${JSON.stringify(args.path)}] ?? globalThis.__stubs[${JSON.stringify(args.path.split('/').pop())}];`, loader: 'js' }));
  } };
  return (await esbuild.build({ entryPoints: [path.resolve(__dirname, '../src', file)], bundle: true, platform: 'node', format: 'cjs', write: false, plugins: [plugin], tsconfigRaw: { compilerOptions: { jsx: 'react' } } })).outputFiles[0].text;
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
  return { render: (...args) => render(() => useScreenNow(...args)), restore: () => { Date.now = realNow; },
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

test('useScreenNow moves on with the day only for a screen that follows it', async () => {
  const { setInterval: realSet, clearInterval: realClear } = globalThis;
  const timers = new Set();
  try {
    for (const follows of [true, false]) {
      timers.clear();
      const h = await screenNowFixture();
      globalThis.setInterval = fn => { timers.add(fn); return fn; };
      globalThis.clearInterval = fn => timers.delete(fn);
      try {
        const first = h.render(follows);
        h.advance(1000); timers.forEach(fn => fn());
        assert.equal(h.render(follows), first, 'the same day keeps its value');
        h.advance(DAY); timers.forEach(fn => fn());
        assert.equal(h.render(follows), follows ? first + 1000 + DAY : first);
      } finally { h.restore(); }
    }
  } finally { Object.assign(globalThis, { setInterval: realSet, clearInterval: realClear }); }
});

// useTodayPicks on a store with the given preferences and cards; `saves` holds every preference write.
async function todayPicksFixture(preferences, cards, folder = {}) {
  const { react, render } = scheduler();
  const state = { ready: true, preferences };
  const saves = [];
  const library = { folders: [{ id: 'f1', title: 'f', createdAt: 1, ...folder }], sets: [{ id: 's1', folderId: 'f1' }], cards };
  globalThis.__stubs = {
    react,
    'react-native': { AppState: { addEventListener: () => ({ remove() {} }) } },
    '@react-navigation/native': {},
    kit: { showError() {} },
    useActiveLibrary: { useActiveLibrary: () => library },
    runtime: { useStore: () => state, store: { getState: () => state,
      saveToday: async today => { saves.push({ today }); state.preferences = { ...state.preferences, today }; } } },
  };
  const { useTodayPicks } = compile(await bundle('ui/useTodayPicks.ts'));
  return { saves, state, library, render: () => render(() => useTodayPicks()) };
}
const plain = value => JSON.parse(JSON.stringify(value));
const DAY = 86400000;
const reviewed = (id, days = 2) => ({ id, setId: 's1', termRichText: id, definitionRichText: id, memory: { stability: 5, difficulty: 5, due: Date.now() + DAY, lastReview: Date.now() - days * DAY, reps: 2, lapses: 0 } });
const dayOf = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

test('useTodayPicks discards picks from before folders and picks again', async () => {
  const old = { day: dayOf(new Date()), bundles: { choice: ['x'], list: [], new: [] }, done: ['choice'] };
  const h = await todayPicksFixture({ today: old }, [reviewed('a')]);
  const { picks } = h.render();
  const { pickStamps, ...folder } = plain(picks.folders.f1);
  assert.deepEqual(folder, { newPerDay: 10, reviewPerDay: 50, bundles: { choice: ['a'], list: [], new: [] }, done: [] });
  assert.deepEqual([pickStamps.new.rev, pickStamps.review.rev], [0, 0]);
  assert.deepEqual(plain(h.saves), [{ today: plain(picks) }]);
});

test('addMore saves the next cards once the folder is done', async () => {
  const h = await todayPicksFixture({}, Array.from({ length: 30 }, (_, i) => reviewed(`c${i}`)), { dailyReview: 1 });
  const { picks, addMore } = h.render();
  assert.equal(picks.folders.f1.bundles.choice.length, 1);
  assert.equal(await addMore('f1', 'more-new'), false);
  assert.equal(await addMore('f1', 'more-review'), true);
  const batch = h.state.preferences.today.folders.f1.bundles['more-review'];
  assert.equal(batch.length, 20);
  assert.ok(!batch.includes(picks.folders.f1.bundles.choice[0]));
  const saves = h.saves.length;
  assert.equal(await addMore('f1', 'more-review'), true);
  assert.equal(h.saves.length, saves);
});
