const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');
const { hookRenderer } = require('../../web/tests/hookRenderer.cjs');

const now = new Date(2026, 11, 27, 12).getTime();
const DAY = 86400000;
const memory = { stability: 5, difficulty: 5, due: now, lastReview: now, reps: 1, lapses: 0 };
const externals = ['react', 'react-native', '../platform/runtime', './theme', './Typography', './Icon'];

/** The real section with deterministic hooks and native view stubs. */
function section(name, { days, folders = [], sets = [], cards = [] }) {
  const file = path.resolve(__dirname, `../src/ui/${name}.tsx`);
  const source = esbuild.buildSync({ entryPoints: [file], bundle: true, platform: 'node', format: 'cjs', write: false, external: externals,
    tsconfigRaw: { compilerOptions: { jsx: 'react' } } }).outputFiles[0].text;
  const renderer = hookRenderer();
  const react = { ...renderer.react, Fragment: 'Fragment', createElement: (type, props, ...children) => ({ type, props: { ...props, children } }) };
  const state = { folders, sets, cards, preferences: { ...(days && { studyLog: { device: 'p', days } }) } };
  const mocks = {
    react, 'react-native': { View: 'View', Pressable: 'Pressable' },
    '../platform/runtime': { useStore: () => state },
    './theme': { useUI: () => ({ colors: {}, s: {}, dark: false }), radius: {} },
    './Typography': { Text: 'Text' }, './Icon': { Icon: 'Icon' },
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', source)(id => mocks[id], module, module.exports);
  return props => nodes(renderer.render(() => module.exports[name]({ now, ...props })));
}
/** Every element, with this app's own small components drawn out. */
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (typeof tree.type === 'function') return nodes(tree.type(tree.props));
  return [tree, ...nodes(tree.props.children)];
}
const words = tree => tree == null || typeof tree === 'boolean' ? '' : typeof tree !== 'object' ? String(tree)
  : Array.isArray(tree) ? tree.map(words).join('') : words(tree.props.children);
const texts = all => all.filter(node => node.type === 'Text').map(words);
const buttons = all => all.filter(node => node.type === 'Pressable');
const button = (all, label) => {
  const found = buttons(all).filter(node => node.props.accessibilityLabel === label);
  assert.equal(found.length, 1, `Expected one button: ${label}`);
  return found[0].props;
};

test('without a record the log says how to start one', () => {
  const all = section('StudyLogSection', {})();
  assert.ok(texts(all).includes('퀴즈를 풀면 날짜별 기록이 쌓여요'));
  assert.equal(buttons(all).length, 0);
});

test('the log opens on today, with every day named and future days off', () => {
  const render = section('StudyLogSection', { days: { '2026-11-30': { p: [3, 3] }, '2026-12-24': { p: [110, 87] }, '2026-12-27': { p: [40, 30] } } });
  let all = render();
  assert.ok(texts(all).includes('2026년 12월'));
  assert.ok(texts(all).includes('12월 27일 · 40장 · 정답률 75%'));
  assert.deepEqual(button(all, '오늘, 12월 27일 · 40장 · 정답률 75%').accessibilityState, { selected: true, disabled: false });
  assert.deepEqual(button(all, '12월 28일 · 푼 카드가 없어요').accessibilityState, { selected: false, disabled: true });
  assert.equal(button(all, '12월 28일 · 푼 카드가 없어요').disabled, true);
  assert.equal(button(all, '다음 달').disabled, true);
  assert.ok(texts(all).includes('110장 · 정답률 79%'), 'last week');

  button(all, '12월 24일 · 110장 · 정답률 79%').onPress();
  all = render();
  assert.ok(texts(all).includes('12월 24일 · 110장 · 정답률 79%'));
  button(all, '이전 달').onPress();
  all = render();
  assert.ok(texts(all).includes('2026년 11월'));
  assert.equal(button(all, '이전 달').disabled, true);
  assert.ok(texts(all).includes('12월 24일 · 110장 · 정답률 79%'), 'the picked day stays');
});

test('a screen left open past midnight moves on to the new day', () => {
  const render = section('StudyLogSection', { days: { '2026-12-27': { p: [40, 30] } } });
  assert.ok(texts(render()).includes('12월 27일 · 40장 · 정답률 75%'));
  assert.ok(texts(render({ now: now + DAY })).includes('12월 28일 · 푼 카드가 없어요'));
});

test('today keeps its own mark on every color, also while another day is picked', () => {
  const render = section('StudyLogSection', { days: { '2026-12-26': { p: [5, 5] }, '2026-12-27': { p: [200, 150] } } });
  const today = '오늘, 12월 27일 · 200장 · 정답률 75%';
  const marks = all => all.filter(node => node.props.testID === 'today-mark').length;
  assert.equal(marks(render()), 1);
  button(render(), '12월 26일 · 5장 · 정답률 100%').onPress();
  const all = render();
  assert.equal(button(all, today).accessibilityState.selected, false);
  assert.equal(marks(all), 1);
  assert.equal(marks(nodes(button(all, today).children)), 1);
});

test('folders open from their row; cards outside every folder have nothing to open', () => {
  const routes = [];
  const nav = { go: route => routes.push(route) };
  const all = section('FolderProgressSection', {
    folders: [{ id: 'f1', title: '행정학', createdAt: 1 }],
    sets: [{ id: 's1', folderId: 'f1', title: 's', createdAt: 1, updatedAt: 1 }, { id: 's2', folderId: null, title: 's', createdAt: 1, updatedAt: 1 }],
    cards: [{ id: 'a', setId: 's1', memory }, { id: 'b', setId: 's1' }, { id: 'c', setId: 's2' }],
  })({ nav });
  assert.equal(buttons(all).length, 1);
  assert.deepEqual(texts(all), ['폴더별 진도', '행정학', '기억 확률 100%', '본 카드 1 / 2', '폴더 없음', '아직 시작하지 않았어요 · 1장']);
  button(all, '행정학, 기억 확률 100%, 본 카드 1 / 2').onPress();
  assert.deepEqual(routes, [{ type: 'folder', folderId: 'f1' }]);
  assert.deepEqual(section('FolderProgressSection', {})({ nav }), []);
});
