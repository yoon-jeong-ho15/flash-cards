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

// useTodayPicks on a store with the given preferences and cards; `saves` holds every preference write.
async function todayPicksFixture(preferences, cards) {
  const { react, render } = scheduler();
  const state = { ready: true, preferences };
  const saves = [];
  globalThis.__stubs = {
    react,
    'react-native': { AppState: { addEventListener: () => ({ remove() {} }) } },
    '@react-navigation/native': {},
    kit: { showError() {} },
    useActiveLibrary: { useActiveLibrary: () => ({ cards }) },
    runtime: { useStore: () => state, store: { setPreferences: async patch => { saves.push(patch); }, getState: () => state } },
  };
  const { useTodayPicks } = compile(await bundle('ui/useTodayPicks.ts'));
  return { saves, render: () => render(() => useTodayPicks()) };
}
const plain = value => JSON.parse(JSON.stringify(value));
const DAY = 86400000;
const reviewed = id => ({ id, setId: 's1', termRichText: id, definitionRichText: id, memory: { stability: 5, difficulty: 5, due: Date.now() + 30 * DAY, lastReview: Date.now() - 2 * DAY, reps: 2, lapses: 0 } });

test('useTodayPicks uses the exam plan', async () => {
  const exam = new Date(); exam.setDate(exam.getDate() + 5);
  const examDate = `${exam.getFullYear()}-${String(exam.getMonth() + 1).padStart(2, '0')}-${String(exam.getDate()).padStart(2, '0')}`;
  const { picks } = (await todayPicksFixture({ examPlan: { examDate } }, [reviewed('a')])).render();
  assert.equal(picks.rule.sprintExam, examDate);
  assert.deepEqual(plain(picks.bundles.choice), ['a']);
});

test('useTodayPicks returns to 20 new cards once', async () => {
  const h = await todayPicksFixture({ examPlan: { slowNew: true, examDate: '2099-01-01' } }, [reviewed('a')]);
  const { picks } = h.render();
  assert.deepEqual(plain(picks.rule), { newCards: 20, resumed: true });
  assert.equal(h.saves.length, 1);
  assert.deepEqual(plain(h.saves[0]), { today: plain(picks), examPlan: { examDate: '2099-01-01' } });

  // Slowing down again the same day waits for tomorrow instead of being undone.
  const again = await todayPicksFixture({ today: plain(picks), examPlan: { slowNew: true } }, [reviewed('a')]);
  again.render();
  assert.equal(again.saves.length, 0);
});

// Renders an exam screen on a small store; `find` returns the elements of a stubbed type.
async function examScreen(file, name, preferences = {}, props = {}) {
  const { react, render } = scheduler();
  react.createElement = (type, elementProps, ...children) => ({ type, props: { ...elementProps, children } });
  const state = { preferences };
  const style = new Proxy({}, { get: () => ({}) });
  globalThis.__stubs = {
    react,
    'react-native': { View: 'View', Pressable: 'Pressable' },
    kit: { Button: 'Button', Field: 'Field', useBusyAction: () => [false, action => action()] },
    theme: { useUI: () => ({ colors: {}, s: style }) },
    Typography: { Text: 'Text' },
    Icon: { Icon: 'Icon' },
    runtime: { useStore: () => state, store: { getState: () => state, setPreferences: async patch => { state.preferences = { ...state.preferences, ...patch }; } } },
  };
  const Screen = compile(await bundle(file))[name];
  const walk = (node, out = []) => { if (Array.isArray(node)) node.forEach(child => walk(child, out)); else if (node?.props) { out.push(node); walk(node.props.children, out); } return out; };
  const find = type => walk(render(() => Screen(props))).filter(node => node.type === type);
  return { state, find, button: title => find('Button').find(node => node.props.title === title),
    texts: () => find('Text').map(node => node.props.children.flat().join('')),
    type: values => values.forEach((value, i) => find('Field')[i].props.onChangeText(value)) };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test('the exam date screen explains wrong dates, saves and clears', async () => {
  const h = await examScreen('ui/ExamDateSettings.tsx', 'ExamDateSettings', { examPlan: { slowNew: true } });
  h.button('저장').props.onPress();
  assert.ok(h.texts().includes('없는 날짜예요. 다시 확인해 주세요.'));
  h.type(['2099', '2', '30']);
  h.button('저장').props.onPress();
  assert.ok(h.texts().includes('없는 날짜예요. 다시 확인해 주세요.'));
  h.type(['2020', '4', '15']);
  h.button('저장').props.onPress();
  assert.ok(h.texts().includes('오늘이나 이후 날짜를 입력해 주세요.'));
  assert.deepEqual(plain(h.state.preferences.examPlan), { slowNew: true });

  h.type(['2099', '4', '5']);
  h.button('저장').props.onPress();
  await settle();
  assert.deepEqual(plain(h.state.preferences.examPlan), { slowNew: true, examDate: '2099-04-05' });
  assert.ok(!h.texts().includes('오늘이나 이후 날짜를 입력해 주세요.'));

  h.button('지우기').props.onPress();
  await settle();
  assert.deepEqual(plain(h.state.preferences.examPlan), { slowNew: true });
  assert.deepEqual(h.find('Field').map(node => node.props.value), ['', '', '']);
  assert.equal(h.button('지우기'), undefined);
});

test('the exam notice opens the settings and saves the answer about new cards', async () => {
  const now = Date.now();
  const day = new Date(now);
  const today = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  const due = Array.from({ length: 151 }, (_, i) => ({ ...reviewed(`d${i}`), memory: { ...reviewed('x').memory, due: now - DAY } }));
  const fresh = [{ id: 'n', setId: 's1', termRichText: 'n', definitionRichText: 'n' }];
  const picks = { day: today, bundles: { choice: [], list: [], weak: [], new: [] }, done: [], rule: { newCards: 20 } };
  const visited = [];
  const open = () => examScreen('ui/ExamNotice.tsx', 'ExamNotice', {}, { picks, cards: [...due, ...fresh], nav: { go: route => visited.push(route.type) } });

  const slow = await open();
  assert.ok(slow.texts().includes('밀린 복습이 151장이에요'));
  slow.find('Pressable')[0].props.onPress();
  assert.deepEqual(visited, ['account']);
  slow.button('10장으로 줄이기').props.onPress();
  await settle();
  assert.deepEqual(plain(slow.state.preferences.examPlan), { slowNew: true });
  assert.ok(slow.texts().includes('내일부터 새 카드를 10장씩 풀어요'));
  assert.equal(slow.button('그대로 할게요'), undefined);

  const keep = await open();
  keep.button('그대로 할게요').props.onPress();
  await settle();
  assert.deepEqual(Object.keys(keep.state.preferences.examPlan), ['slowAskAfter']);
  assert.equal(keep.button('그대로 할게요'), undefined);
});
