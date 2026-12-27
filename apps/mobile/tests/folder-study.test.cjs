const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');
const { harness: storeHarness, item, load, tick } = require('./helpers.cjs');
const { folderCards } = load('core/content.ts');
const types = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));

const DAY = 86400000;
/** A stored memory that was last reviewed `ageDays` ago: remembered (30, 0), fading (10, 20), forgetting (2, 60). */
const memoryAged = (stability, ageDays, now = Date.now()) => {
  const lastReview = now - ageDays * DAY;
  return { stability, difficulty: 5, due: lastReview + stability * DAY, lastReview, reps: 2, lapses: 0 };
};
const REMEMBERED = () => memoryAged(30, 0);
const FADING = () => memoryAged(10, 20);
const FORGETTING = () => memoryAged(2, 60);
const percentOf = card => types.recallPercent(card, Date.now());

const externals = ['react-native-safe-area-context', 'react-native-svg', 'react', 'react-native', 'expo-haptics', '../platform/runtime', '../editor/RichText', './kit', './CardComposer', './Icon', './useSwipeMotion', './useScreenNow', './FolderForm', './FolderPicker', './Typography', './theme', './SetInfoForm'];
const sources = Object.fromEntries(['Study', 'SetLibrary', 'FolderLibrary', 'Search', 'SetDetail', 'StudyFolder', 'SetTile', 'Quiz', 'ListQuiz', 'QuizLoading', 'EditCard', 'QuizCardEdit'].map(name => [name, esbuild.buildSync({
  entryPoints: [path.resolve(__dirname, `../src/ui/${name}.tsx`)], bundle: true, platform: 'node', format: 'cjs',
  write: false, external: externals, tsconfigRaw: { compilerOptions: { jsx: 'react' } },
}).outputFiles[0].text]));

// Render the actual screen functions with deterministic hooks and native view stubs.
function screenHarness(store, screen, exportName = screen, dimensions = { width: 390, fontScale: 1 }) {
  const slots = [];
  const cardSlots = [];
  const flipAnimations = [];
  let activeSlots = slots, cursor = 0, dirty = false, effects = [], swipeProps, reduceMotionChanged;
  const cleanup = (hooks) => hooks.splice(0).forEach(slot => slot?.cleanup?.());
  const changed = (a, b) => !a || !b || a.length !== b.length || a.some((value, i) => !Object.is(value, b[i]));
  const effect = (fn, deps) => {
    const i = cursor++;
    const hooks = activeSlots;
    if (changed(hooks[i]?.deps, deps)) effects.push(() => { hooks[i]?.cleanup?.(); hooks[i] = { deps, cleanup: fn() }; });
  };
  const react = {
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }), Fragment: 'Fragment',
    useState(initial) {
      const i = cursor++;
      const hooks = activeSlots;
      if (!hooks[i]) {
        const slot = { value: typeof initial === 'function' ? initial() : initial };
        slot.set = next => {
          const value = typeof next === 'function' ? next(slot.value) : next;
          if (!Object.is(value, slot.value)) { slot.value = value; dirty = true; }
        };
        hooks[i] = slot;
      }
      return [hooks[i].value, hooks[i].set];
    },
    useRef(value) { const i = cursor++; return activeSlots[i] ??= { current: value }; },
    useMemo(fn, deps) { const i = cursor++; if (changed(activeSlots[i]?.deps, deps)) activeSlots[i] = { deps, value: fn() }; return activeSlots[i].value; },
    useCallback(fn, deps) { return react.useMemo(() => fn, deps); },
    useImperativeHandle(ref, create) {
      effect(() => {
        ref.current = create();
        return () => { ref.current = null; };
      });
    },
    useEffect: effect, useLayoutEffect: effect, useDeferredValue: value => value,
  };
  class Value { setValue() {} stopAnimation() {} interpolate() { return 0; } }
  const loops = { running: 0 };
  const loop = () => ({ start: () => { loops.running++; }, stop: () => { loops.running--; } });
  const native = { useWindowDimensions: () => dimensions, StyleSheet: { create: value => value }, Animated: { Value, View: 'Animated.View', timing: (_, config) => ({ start: () => flipAnimations.push(config) }), loop }, Easing: { inOut: value => value, cubic: 'cubic' },
    AccessibilityInfo: {
      isReduceMotionEnabled: async () => false,
      addEventListener: (_, listener) => {
        reduceMotionChanged = listener;
        return { remove: () => { reduceMotionChanged = undefined; } };
      },
    },
    ...Object.fromEntries(['View', 'Text', 'Pressable', 'ScrollView', 'FlatList', 'ActivityIndicator', 'Modal'].map(name => [name, name])),
  };
  const mocks = {
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    'react-native-svg': { __esModule: true, default: 'Svg', Path: 'Svg.Path', Rect: 'Svg.Rect', Circle: 'Svg.Circle' },
    './Typography': { Text: 'Text', TextInput: 'TextInput' },
    './theme': { useUI: () => ({ colors: {}, s: {}, uiScale: 1, dark: false, shadow: { low: '', card: '' } }), useThemedStyles: factory => factory({}), surfaceBorder: () => 'transparent', radius: { control: 10, card: 12, sheet: 20, pill: 99 }, space: { xxs: 2, xs: 4, sm: 8 } },
    react, 'react-native': native, '../platform/runtime': { store, useStore: () => store.getState() },
    '../editor/RichText': { RichText: 'RichText' }, './CardComposer': { CardComposer: 'CardComposer' },
    './FolderPicker': { FolderPicker: 'FolderPicker' },
    './SetInfoForm': { SetInfoForm: 'SetInfoForm' }, './Icon': { Icon: 'Icon' }, './FolderForm': { FolderForm: 'FolderForm' },
    './kit': { colors: {}, s: {}, useBusyAction: () => [false, fn => fn()], useImage: () => () => {}, attempt: fn => fn(), showError: error => { throw error; },
      // The tone name stands in for a palette color so tests can read which color a level got.
      recallColors: (_colors, level) => {
        const tone = types.recallTone(level);
        return { color: tone, background: tone };
      },
      tallyColors: (colors, tally) => mocks['./kit'].recallColors(colors, types.recallLevelOfAverage(tally.average)),
      ...Object.fromEntries(['Attachment', 'Button', 'Empty', 'Progress', 'Chips', 'Field', 'Select', 'Sheet', 'Dialog', 'NoticeDialog', 'RecallBadge'].map(name => [name, name])),
    },
    './useScreenNow': { useScreenNow: () => Date.now() },
    './useSwipeMotion': { useSwipeMotion: props => {
      swipeProps = props;
      return {
        panHandlers: {}, style: {}, transitioning: false,
        isTap: () => true, prepareFlip: () => true,
        navigate: delta => props.onNavigate(delta, props.cardId),
      };
    } },
    'expo-haptics': { impactAsync: async () => {}, selectionAsync: async () => {}, notificationAsync: async () => {},
      ImpactFeedbackStyle: { Light: 'light' }, NotificationFeedbackType: { Success: 'success', Error: 'error', Warning: 'warning' } },
  };
  const module = { exports: {} };
  const deterministicMath = Object.assign(Object.create(Math), { random: () => 0 });
  new Function('require', 'module', 'exports', 'Math', sources[screen])(name => {
    assert.ok(name in mocks, `Unexpected screen dependency: ${name}`);
    return mocks[name];
  }, module, module.exports, deterministicMath);
  return {
    render(props) {
      let tree, count = 0;
      do {
        dirty = false; cursor = 0; effects = []; activeSlots = slots;
        tree = module.exports[exportName](props);
        const card = nodes(tree).find(node => node.type?.name === 'StudyCard');
        if (card) {
          activeSlots = cardSlots;
          cursor = 0;
          card.props.children = [card.type(card.props)];
        } else {
          cleanup(cardSlots);
        }
        // These quiz parts hold no state, so their output can stand in for their children.
        expandQuizParts(tree);
        effects.forEach(fn => fn());
        assert.ok(++count < 20, 'screen should settle without a render loop');
      } while (dirty);
      return tree;
    },
    next: () => swipeProps.onNavigate(1, swipeProps.cardId),
    currentId: () => swipeProps.cardId,
    swipeDisabled: () => swipeProps.disabled,
    startSwipe: () => swipeProps.onSwipeStart?.(),
    swipe: () => swipeProps,
    setReduceMotion: (enabled) => reduceMotionChanged(enabled),
    flipAnimations,
    loops,
    cleanup: () => { cleanup(cardSlots); cleanup(slots); },
  };
}

function expandQuizParts(tree) {
  for (const part of nodes(tree).filter(node => ['QuizScreen', 'QuizQuestionCard', 'QuizHeader', 'QuizBar', 'QuizResult'].includes(node.type?.name))) {
    part.props.children = [part.type(part.props)];
    expandQuizParts(part.props.children);
  }
}
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree, ...nodes(tree.props?.children), ...nodes(tree.props?.ListHeaderComponent), ...nodes(tree.props?.ListFooterComponent)];
}
const button = (tree, title) => {
  const found = nodes(tree).find(node => node.type === 'Button' && node.props.title === title);
  assert.ok(found, `Missing button: ${title}`);
  return found.props;
};
const text = tree => tree == null || tree === '' || typeof tree === 'boolean' ? '' : typeof tree !== 'object' ? String(tree)
  : Array.isArray(tree) ? tree.map(text).join('') : text(tree.props?.children);
const component = (tree, name) => {
  const found = nodes(tree).find(node => typeof node.type === 'function' && node.type.name === name);
  assert.ok(found, `Missing component: ${name}`);
  return found;
};
const accessible = (tree, role, label) => {
  const found = nodes(tree).filter(node => node.props?.accessibilityRole === role && node.props.accessibilityLabel === label);
  assert.equal(found.length, 1, `Expected one ${role}: ${label}`);
  return found[0].props;
};
async function chooseLayout(tree, layout) {
  const selector = component(tree, 'CollectionLayoutToggle');
  const control = selector.type(selector.props);
  accessible(control, 'radiogroup', '목록 표시 방식');
  accessible(control, 'radio', layout === 'list' ? '목록 보기' : '그리드 보기').onPress();
  // The control handles the promise; wait for the store's durable serial write.
  await tick();
}

async function fixture() {
  const { store } = storeHarness();
  await store.switchUser(null);
  const folder = await store.saveFolder(undefined, '전체 학습', '');
  const other = await store.saveFolder(undefined, '다른 폴더', '');
  const empty = await store.saveFolder(undefined, '빈 폴더', '');
  const first = await store.saveSet(undefined, { title: '영어', folderId: folder }, [item('apple'), item('banana')]);
  const second = await store.saveSet(undefined, { title: '수학', folderId: folder }, [item('원의 넓이')]);
  await store.saveSet(undefined, { title: '다른 세트', folderId: other }, [item('outside')]);
  await store.saveSet(undefined, { title: '미분류 세트' }, [item('root')]);
  const own = folderCards(store.getState().cards, store.getState().sets, folder);
  await store.updateCard(own[0].id, { memory: REMEMBERED() });
  await store.setPreferences({ lastStudiedSetId: first });
  return { store, folder, other, empty, first, second, ids: own.map(card => card.id) };
}

test('library folder supports filtering and keeps study actions in the study tab', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'SetLibrary');
  let destination;
  const props = { folderId: f.folder, nav: { go: route => { destination = route; }, back() {} } };
  try {
    let tree = screen.render(props);
    nodes(tree).find(node => node.type === 'Field').props.onChangeText('검색 결과 없음');
    tree = screen.render(props);
    assert.equal(nodes(tree).find(node => node.type === 'FlatList').props.data.length, 0);
    assert.ok(!nodes(tree).some(node => node.type === 'Button' && node.props.title === '폴더 전체 랜덤 학습'));
    const empty = screen.render({ ...props, folderId: f.empty });
    assert.equal(nodes(empty).find(node => node.type === 'FlatList').props.data.length, 0);
  } finally { screen.cleanup(); }
});

test('folder study shuffles all cards once, retains learned cards, shows source sets and returns to the folder', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'Study');
  let exits = 0;
  const props = { folderId: f.folder, onExit: () => exits++ };
  try {
    const seen = [];
    for (let i = 0; i < 3; i++) {
      const tree = screen.render(props);
      seen.push(screen.currentId());
      const card = f.store.getState().cards.find(card => card.id === screen.currentId());
      const cardSet = f.store.getState().sets.find(cardSet => cardSet.id === card.setId);
      assert.ok(text(tree).includes(`현재 세트: ${cardSet.title}`));
      screen.next();
    }
    assert.deepEqual(seen, [f.ids[1], f.ids[2], f.ids[0]]);
    assert.equal(f.store.getState().preferences.lastStudiedSetId, f.first);
    const finished = screen.render(props);
    button(finished, '폴더로 돌아가기').onPress();
    assert.equal(exits, 1);
    assert.equal(button(finished, '다시 볼 카드만 다시 학습').disabled, true, 'nothing marked');
    button(finished, '전체 카드 다시 학습').onPress();
    let tree = screen.render(props);
    assert.ok(text(tree).includes('카드 1/3'), 'folder study restarts with every card');
    button(tree, '다시 볼게요').onPress();
    screen.render(props); screen.next(); screen.render(props); screen.next();
    tree = screen.render(props);
    button(tree, '다시 볼 카드만 다시 학습').onPress();
    assert.ok(text(screen.render(props)).includes('카드 1/1'));
  } finally { screen.cleanup(); }
});

test('folder study preserves position on edits/progress and reconciles deletion and moved sets', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'Study');
  const props = { folderId: f.folder, onExit() {} };
  try {
    screen.render(props); screen.next(); screen.render(props);
    assert.equal(screen.currentId(), f.ids[2]);
    await f.store.updateCard(f.ids[2], { termRichText: '<p>수정한 질문</p>', definitionRichText: '<p>정답</p>' });
    await f.store.updateCard(f.ids[2], { memory: FORGETTING() });
    const edited = screen.render(props);
    assert.equal(screen.currentId(), f.ids[2]);
    assert.ok(nodes(edited).some(node => node.type === 'RichText' && node.props.html === '<p>수정한 질문</p>'));
    assert.equal(f.store.getState().cards.find(card => card.id === f.ids[2]).setId, f.second);
    await f.store.deleteCard(f.ids[1]); screen.render(props);
    assert.equal(screen.currentId(), f.ids[2]);
    await f.store.moveSet(f.second, f.other); screen.render(props);
    assert.equal(screen.currentId(), f.ids[0]);
    await f.store.deleteCard(f.ids[0]);
    assert.ok(nodes(screen.render(props)).some(node => node.type === 'NoticeDialog' && node.props.title === '학습할 카드가 없어요'));
  } finally { screen.cleanup(); }
});

test('set study starts with every card in order and notRememberedOnly limits it to cards not at the remembered level', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'Study');
  try {
    screen.render({ setId: f.first, onExit() {} });
    assert.equal(screen.currentId(), f.ids[0], 'the remembered card is still studied by default');
    const limited = screenHarness(f.store, 'Study');
    try {
      limited.render({ setId: f.first, notRememberedOnly: true, onExit() {} });
      assert.equal(limited.currentId(), f.ids[1]);
    } finally { limited.cleanup(); }
  } finally { screen.cleanup(); }
});

test('study has no know button or badge; Again marks and advances without touching storage or scores', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'Study');
  const props = { setId: f.first, onExit() {} };
  f.store.recordReview = async () => { throw new Error('study must not write progress'); };
  const before = JSON.stringify(f.store.getState().cards);
  try {
    let tree = screen.render(props);
    assert.ok(!text(tree).includes('알아요') && !text(tree).includes('몰라요'));
    assert.ok(text(tree).includes('다시 볼 카드 0장'));
    const id = screen.currentId();
    const again = button(tree, '다시 볼게요');
    again.onPress(); again.onPress();
    tree = screen.render(props);
    assert.equal(screen.currentId(), f.ids[1], 'a double tap advances only once');
    assert.notEqual(screen.currentId(), id);
    assert.ok(text(tree).includes('다시 볼 카드 1장'));
    assert.equal(JSON.stringify(f.store.getState().cards), before, 'nothing is stored');
  } finally { screen.cleanup(); }
});

test('study result shows the set average recall and the cards marked to review again, which restart as the next round', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'Study');
  const props = { setId: f.first, onExit() {} };
  await f.store.updateCard(f.ids[1], { memory: FORGETTING() });
  try {
    let tree = screen.render(props);
    button(tree, '다시 볼게요').onPress();
    screen.render(props); screen.next();
    const finished = screen.render(props);
    const ring = component(finished, 'ResultRing');
    const percent = Math.round((percentOf(f.store.getState().cards.find(card => card.id === f.ids[0])) + percentOf(f.store.getState().cards.find(card => card.id === f.ids[1]))) / 2);
    assert.ok(percent > 75 && percent < 90, 'the fixture average sits at the fading level');
    assert.deepEqual([ring.props.percent, ring.props.label, ring.props.caption], [percent, `${percent}%`, '기억 확률']);
    assert.equal(ring.props.stroke, 'yellow', 'a fading-level average is drawn yellow');
    const shown = text(finished);
    assert.ok(shown.includes('학습을 마쳤어요'));
    assert.ok(shown.includes('전체 2장 중 1장을 다시 보기로 표시했어요.'));
    const values = nodes(finished).filter(node => node.type === 'Text').map(text);
    assert.ok(values.includes(`${percent}%`) && values.includes('1장'), 'stat values sit under their labels');
    assert.ok(!shown.includes(`기억 확률 ${percent}%`) && !shown.includes('다시 볼 카드 1장'), 'values do not repeat the label');
    assert.ok(!/친숙도|\d점/.test(shown), 'no score copy is left');
    assert.ok(shown.includes('apple'), 'the marked card is listed');
    assert.ok(!shown.includes('banana'));
    button(finished, '다시 볼 카드만 다시 학습').onPress();
    tree = screen.render(props);
    assert.ok(text(tree).includes('카드 1/1') && text(tree).includes('2회차'));
    assert.equal(screen.currentId(), f.ids[0]);
    assert.ok(text(tree).includes('다시 볼 카드 0장'), 'marks reset each round');
    screen.next();
    const unmarked = screen.render(props);
    assert.ok(text(unmarked).includes('끝까지 살펴봤어요!'));
    assert.ok(text(unmarked).includes('전체 1장을 살펴봤어요.'), 'round 2 counts only the cards in that round');
    assert.equal(button(unmarked, '다시 볼 카드만 다시 학습').disabled, true);
  } finally { screen.cleanup(); }
});

test('a swipe interrupts card flipping instead of waiting for the flip animation', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'Study');
  const props = { setId: f.first, onExit() {} };
  const flipControl = tree => nodes(tree).find(node => node.type === 'Pressable'
    && node.props.accessibilityLabel === '카드 뒤집기');
  try {
    screen.render(props);
    await tick();
    let tree = screen.render(props);
    flipControl(tree).props.onPress();
    tree = screen.render(props);
    const visibleFace = nodes(tree).find(node => node.props?.importantForAccessibility === 'auto');
    assert.ok(text(visibleFace).includes('답변'));
    assert.equal(button(tree, '다시 볼게요').disabled, true, 'marking stays disabled while the flip animation is in progress');
    assert.equal(screen.swipeDisabled(), false, 'flipping must not block a new swipe');
    screen.startSwipe();
    tree = screen.render(props);
    assert.equal(button(tree, '다시 볼게요').disabled, false, 'the new swipe immediately cancels the flip');
    screen.next(); screen.render(props); screen.next();
    assert.ok(button(screen.render(props), '전체 카드 다시 학습'));
  } finally { screen.cleanup(); }
});

test('the card scrolls its visible face first and hands only the residual movement to the page', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'Study');
  const props = { setId: f.first, onExit() {} };
  const scrollViews = tree => nodes(tree).filter(node => node.type === 'ScrollView');
  const attach = (view, { y, height, content }) => {
    const positions = [];
    const enabled = [];
    view.props.ref.current = {
      scrollTo: value => positions.push(value),
      setNativeProps: ({ scrollEnabled }) => enabled.push(scrollEnabled),
    };
    view.props.onScroll({ nativeEvent: { contentOffset: { y } } });
    view.props.onLayout({ nativeEvent: { layout: { height } } });
    view.props.onContentSizeChange(0, content);
    return { positions, enabled };
  };
  try {
    screen.render(props);
    await tick();
    const [page, front, back] = scrollViews(screen.render(props));
    const outer = attach(page, { y: 40, height: 200, content: 420 });
    const question = attach(front, { y: 30, height: 100, content: 150 });
    const answer = attach(back, { y: 0, height: 100, content: 300 });
    screen.swipe().onTouchActive(true);
    assert.deepEqual(scrollViews(screen.render(props)).map(view => view.props.scrollEnabled), [false, false, false]);
    assert.deepEqual(outer.enabled, [false]);

    screen.swipe().onVerticalDrag(-12);
    assert.deepEqual(question.positions, [{ y: 42, animated: false }]);
    assert.deepEqual(outer.positions, []);

    screen.swipe().onVerticalDrag(-28);
    assert.deepEqual(question.positions.at(-1), { y: 50, animated: false });
    assert.deepEqual(outer.positions, [{ y: 60, animated: false }]);
    screen.swipe().onVerticalDrag(100);
    assert.deepEqual(question.positions.at(-1), { y: 0, animated: false });
    assert.deepEqual(outer.positions.at(-1), { y: 10, animated: false });
    assert.deepEqual(answer.positions, []);

    screen.swipe().onVerticalRelease(-0.5);
    assert.deepEqual(question.positions.at(-1), { y: 50, animated: true });
    assert.deepEqual(outer.positions.at(-1), { y: 40, animated: true });
    screen.swipe().onTouchActive(false);
    assert.deepEqual(scrollViews(screen.render(props)).map(view => view.props.scrollEnabled), [true, true, true]);

    screen.swipe().onTouchActive(true);
    screen.next(); screen.render(props); screen.next();
    assert.ok(button(screen.render(props), '전체 카드 다시 학습'));
    assert.deepEqual(outer.enabled, [false, true, false, true], 'unmount releases the page scroll lock');
  } finally { screen.cleanup(); }
});

test('reduced motion flips to the answer immediately and keeps dock navigation working', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'Study');
  const props = { setId: f.first, notRememberedOnly: false, onExit() {} };
  try {
    screen.render(props);
    await tick();
    screen.setReduceMotion(true);
    let tree = screen.render(props);
    assert.equal(screen.swipe().reduceMotion, true);
    const flip = nodes(tree).find(node => node.type === 'Pressable' && node.props.accessibilityLabel === '카드 뒤집기');
    flip.props.onPress();
    tree = screen.render(props);
    const visibleFace = nodes(tree).find(node => node.props?.importantForAccessibility === 'auto');
    assert.ok(text(visibleFace).includes('답변'));
    assert.deepEqual(screen.flipAnimations, []);
    assert.equal(button(tree, '다시 볼게요').disabled, false);

    const next = accessible(tree, 'button', '다음 카드');
    next.onPress();
    next.onPress();
    tree = screen.render(props);
    assert.equal(screen.currentId(), f.ids[1]);
    const nextFace = nodes(tree).find(node => node.props?.importantForAccessibility === 'auto');
    assert.ok(text(nextFace).includes('질문'));
    accessible(tree, 'button', '이전 카드').onPress();
    screen.render(props);
    assert.equal(screen.currentId(), f.ids[0]);
  } finally { screen.cleanup(); }
});



test('set detail leads with a cover hero and a study button that opens a mode dialog', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'SetDetail');
  let destination;
  const dialogButton = (tree, title) => {
    const dialog = nodes(tree).find(node => node.type === 'Dialog' && node.props.title === '학습 방식 선택');
    assert.ok(dialog, 'study mode dialog is open');
    return nodes(dialog).find(node => node.type === 'Button' && node.props.title === title).props;
  };
  try {
    const props = { setId: f.first, nav: { go: route => { destination = route; }, back() {} } };
    let tree = screen.render(props);
    const shown = nodes(tree).filter(node => node.type === 'Text').map(text).join('');
    assert.ok(shown.includes('기억 확률 100% · 새 카드 1장'), 'the average counts rated cards only; new cards are listed apart');
    assert.ok(shown.includes('카드 2장'));
    assert.equal(nodes(tree).some(node => node.type?.name === 'Toggle'), false, 'no inline study toggles');
    accessible(tree, 'button', '카드 추가하기').onPress();
    assert.deepEqual(destination, { type: 'edit-set', setId: f.first, appendCard: true });
    assert.equal(accessible(tree, 'button', '카드 순서 변경').disabled, false);

    const modes = [
      ['순서대로', false, false],
      ['섞기', true, false],
      ['익숙하지 않은 카드만 학습', false, true],
    ];
    for (const [title, shuffle, notRememberedOnly] of modes) {
      destination = undefined;
      button(tree, '학습하기').onPress();
      tree = screen.render(props);
      dialogButton(tree, title).onPress();
      assert.deepEqual(destination, { type: 'study', setId: f.first, shuffle, notRememberedOnly });
      tree = screen.render(props);
      assert.equal(nodes(tree).some(node => node.type === 'Dialog' && node.props.title === '학습 방식 선택'), false);

      const studyScreen = screenHarness(f.store, 'Study');
      const studyProps = { setId: destination.setId, shuffle: destination.shuffle, notRememberedOnly: destination.notRememberedOnly, onExit() {} };
      try {
        studyScreen.render(studyProps);
        const seen = [studyScreen.currentId()];
        if (!notRememberedOnly) {
          studyScreen.next();
          studyScreen.render(studyProps);
          seen.push(studyScreen.currentId());
        }
        const expected = notRememberedOnly ? [f.ids[1]] : shuffle ? [f.ids[1], f.ids[0]] : [f.ids[0], f.ids[1]];
        assert.deepEqual(seen, expected);
      } finally { studyScreen.cleanup(); }
    }

    const list = nodes(tree).find(node => node.type === 'FlatList');
    const card = list.props.data[0];
    const edit = nodes(list.props.renderItem({ item: card })).find(node => node.props?.accessibilityLabel === '카드 수정');
    edit.props.onPress();
    assert.deepEqual(destination, { type: 'edit-set', setId: f.first, focusCardId: card.id });
    nodes(tree).find(node => node.type === 'Field').props.onChangeText('검색 결과 없음');
    tree = screen.render(props);
    assert.equal(nodes(tree).find(node => node.type === 'FlatList').props.data.length, 0);
    assert.equal(button(tree, '학습하기').disabled, false, 'search results do not change what is studied');

    for (const card of f.store.getState().cards.filter(card => card.setId === f.first)) await f.store.deleteCard(card.id);
    tree = screen.render(props);
    assert.equal(button(tree, '학습하기').disabled, true);
    assert.equal(accessible(tree, 'button', '카드 순서 변경').disabled, true);
  } finally { screen.cleanup(); }
});


test('study folder offers ordered and random study plus compact per-set setup actions', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'StudyFolder');
  let destination;
  const props = { folderId: f.folder, nav: { go: route => { destination = route; }, back() {} } };
  try {
    const tree = screen.render(props);
    button(tree, '폴더 전체 정방향 학습').onPress();
    assert.deepEqual(destination, { type: 'folder-study', folderId: f.folder, shuffle: false });
    button(tree, '폴더 전체 랜덤 학습').onPress();
    assert.deepEqual(destination, { type: 'folder-study', folderId: f.folder, shuffle: true });
    button(tree, '폴더 전체 4지선다').onPress();
    assert.deepEqual(destination, { type: 'folder-quiz', folderId: f.folder, mode: 'choice' });
    button(tree, '폴더 전체 항목 모두 고르기').onPress();
    assert.deepEqual(destination, { type: 'folder-quiz', folderId: f.folder, mode: 'list' });
    const list = nodes(tree).find(node => node.type === 'FlatList');
    assert.deepEqual(new Set(list.props.data.map(cardSet => cardSet.id)), new Set([f.first, f.second]));
    const play = nodes(list.props.renderItem({ item: list.props.data[0] })).find(node => node.props?.accessibilityLabel?.startsWith(`${list.props.data[0].title}, 카드`));
    assert.equal(play.props.accessibilityRole, 'button');
    play.props.onPress();
    const modal = nodes(screen.render(props)).find(node => node.props?.onChoose);
    assert.ok(modal, 'the folder set opens its study order chooser');
    modal.props.onChoose(false);
    assert.deepEqual(destination, { type: 'study', setId: list.props.data[0].id, shuffle: false, notRememberedOnly: false });
    const empty = screen.render({ ...props, folderId: f.empty });
    assert.equal(nodes(empty).find(node => node.type === 'FlatList').props.data.length, 0);
    assert.equal(button(empty, '폴더 전체 정방향 학습').disabled, true);
    assert.equal(button(empty, '폴더 전체 랜덤 학습').disabled, true);
    await f.store.deleteFolder(f.folder);
    assert.ok(nodes(screen.render(props)).some(node => node.type === 'NoticeDialog' && node.props.title === '폴더를 찾을 수 없어요'));
  } finally { screen.cleanup(); }
});

test('explicit ordered set study starts at card one including learned cards, while shuffle permutes all cards', async () => {
  const f = await fixture();
  for (const shuffle of [false, true]) {
    const screen = screenHarness(f.store, 'Study');
    const props = { setId: f.first, shuffle, notRememberedOnly: false, onExit() {} };
    try {
      screen.render(props);
      const seen = [screen.currentId()];
      screen.next();
      screen.render(props);
      seen.push(screen.currentId());
      assert.deepEqual(seen, shuffle ? [f.ids[1], f.ids[0]] : [f.ids[0], f.ids[1]]);
    } finally { screen.cleanup(); }
  }
});


test('ordered folder study follows the visible set order and each set card order, including learned cards and restarts', async () => {
  const f = await fixture();
  await f.store.setPreferences({ folderSetSort: 'name-desc' });
  // Saving the first set moves its cards after the second set in storage.
  const cardSet = f.store.getState().sets.find(item => item.id === f.first);
  await f.store.saveSet(f.first, { title: cardSet.title, folderId: f.folder }, f.store.getState().cards.filter(card => card.setId === f.first));
  const screen = screenHarness(f.store, 'Study');
  const props = { folderId: f.folder, shuffle: false, onExit() {} };
  try {
    const seen = [];
    for (let index = 0; index < 3; index++) {
      screen.render(props);
      seen.push(screen.currentId());
      screen.next();
    }
    assert.deepEqual(seen, [f.ids[0], f.ids[1], f.ids[2]]);
    const finished = screen.render(props);
    button(finished, '전체 카드 다시 학습').onPress();
    screen.render(props);
    assert.equal(screen.currentId(), f.ids[0]);
  } finally { screen.cleanup(); }
});

test('settings button in study bar opens font settings modal during study', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'Study');
  const props = { folderId: f.folder, onExit() {} };
  try {
    let tree = screen.render(props);
    const settingsButton = nodes(tree).find(node => node.props?.accessibilityLabel === '학습 설정');
    assert.ok(settingsButton, 'Settings button should exist in study bar');
    settingsButton.props.onPress();
    tree = screen.render(props);
    const modal = nodes(tree).find(node => typeof node.type === 'function' && node.type.name === 'StudyFontSettingsModal');
    assert.ok(modal, 'Font settings modal should open on tap');
    assert.equal(screen.swipeDisabled(), true, 'Card swiping should be disabled while settings modal is open');
    modal.props.onClose();
    tree = screen.render(props);
    assert.equal(nodes(tree).find(node => typeof node.type === 'function' && node.type.name === 'StudyFontSettingsModal'), undefined);
    assert.equal(screen.swipeDisabled(), false, 'Card swiping should be re-enabled after closing settings modal');
  } finally { screen.cleanup(); }
});

async function layoutFixture() {
  const f = await fixture();
  const own = f.store.getState().cards.filter(card => card.setId === f.first);
  await f.store.saveSet(f.first, { title: '영어', folderId: f.folder }, [...own, item('apricot'), item('제외')]);
  const extra = await f.store.saveSet(undefined, { title: '추가', folderId: f.folder }, [item('apple extra')]);
  const completed = await f.store.saveSet(undefined, { title: '완료', folderId: f.folder }, [item('apple completed')]);
  await f.store.updateCard(f.store.getState().cards.find(card => card.setId === completed).id, { memory: REMEMBERED() });
  await f.store.updateCard(f.store.getState().cards.find(card => card.setId === extra).id, { memory: FORGETTING() });
  for (const term of ['banana', 'apricot']) {
    await f.store.updateCard(f.store.getState().cards.find(card => card.setId === f.first && card.termRichText.includes(term)).id, { memory: FORGETTING() });
  }
  const root = await f.store.saveSet(undefined, { title: '추가 미분류' }, [item('root two')]);
  await f.store.setPreferences({ collectionLayout: 'grid', folderSort: 'name-desc', setSort: 'name-desc', folderSetSort: 'name-desc' });
  return { ...f, extra, completed, root };
}

test('fixed library lists preserve items, sorting and active filters when the shared layout changes elsewhere', async t => {
  const f = await layoutFixture();
  const nav = { go() {}, back() {} };
  for (const [name, props] of [
    ['FolderLibrary', { nav, onNewFolder() {} }],
    ['SetLibrary', { nav }],
    ['SetLibrary', { nav, folderId: f.folder }],
  ]) {
    await t.test(`${name}${props.folderId ? ' inside a folder' : ''}`, async () => {
      await f.store.setPreferences({ collectionLayout: 'grid' });
      const screen = screenHarness(f.store, name);
      const controller = screenHarness(f.store, 'Search');
      try {
        let tree = screen.render(props);
        if (name === 'SetLibrary') {
          nodes(tree).find(node => node.type === 'Field').props.onChangeText('a');
          nodes(tree).find(node => node.type === 'Pressable' && text(node) === '잊어 가는 중').props.onPress();
          tree = screen.render(props);
        }
        const expected = name === 'FolderLibrary' ? [f.folder, f.empty, f.other] : [f.extra, f.first];
        for (const layout of ['grid', 'list', 'grid']) {
          await chooseLayout(controller.render({ nav }), layout);
          tree = screen.render(props);
          const list = nodes(tree).find(node => node.type === 'FlatList');
          assert.equal(f.store.getState().preferences.collectionLayout, layout);
          assert.equal(list.props.numColumns, 1, 'library stays a single-column list');
          assert.equal(nodes(tree).some(node => node.type?.name === 'CollectionLayoutToggle'), false, 'fixed lists do not offer a layout choice');
          assert.deepEqual(list.props.data.map(item => item.id), expected, 'items and descending name order are preserved');
          assert.equal(nodes(tree).find(node => node.type === 'Select').props.value, 'name-desc');
          if (name === 'SetLibrary') {
            assert.equal(nodes(tree).find(node => node.type === 'Field').props.value, 'a');
            assert.equal(nodes(tree).find(node => node.type === 'Pressable' && text(node) === '잊어 가는 중').props.accessibilityState.selected, true);
          } else {
            const unfiled = nodes(list.props.ListFooterComponent).filter(node => node.type?.name === 'SetTile');
            assert.deepEqual(unfiled.map(node => node.props.set.id), [f.root, f.store.getState().sets.find(cardSet => cardSet.title === '미분류 세트').id]);
            for (const tile of unfiled) {
              const wrapper = nodes(list.props.ListFooterComponent).find(node => node.props?.children?.includes(tile));
              assert.equal(wrapper.props.style.width, '100%', 'unfiled sets also stay in list layout');
            }
          }
        }
      } finally { screen.cleanup(); controller.cleanup(); }
    });
  }
});

test('a card found by search is numbered by its place in the set', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'Search');
  try {
    const footer = nodes(screen.render({ nav: { go() {}, back() {} }, initialQuery: 'banana' }))
      .find(node => node.type === 'FlatList').props.ListFooterComponent;
    accessible(footer, 'button', '영어 세트의 2번 카드 열기');
    assert.ok(nodes(footer).some(node => node.type === 'Text' && text(node) === '영어 · 02'));
  } finally { screen.cleanup(); }
});

test('switchable study, search and card collections preserve items, order and active filters in both layouts', async t => {
  const f = await layoutFixture();
  const nav = { go() {}, back() {} };
  for (const [file, name, props] of [
    ['Search', 'Search', { nav }],
    ['StudyFolder', 'StudyFolder', { nav, folderId: f.folder }],
    ['SetDetail', 'SetDetail', { nav, setId: f.first }],
  ]) {
    await t.test(name, async () => {
      await f.store.setPreferences({ collectionLayout: 'grid' });
      const screen = screenHarness(f.store, file, name);
      try {
        let tree = screen.render(props);
        if (name === 'Search' || name === 'SetDetail') {
          nodes(tree).find(node => node.type === 'Field').props.onChangeText('a');
          if (name === 'SetDetail') nodes(tree).find(node => node.type === 'Chips').props.onChange('forgetting');
          tree = screen.render(props);
        }
        const list = nodes(tree).find(node => node.type === 'FlatList');
        const ids = list.props.data.map(item => item.id);
        assert.equal(list.props.numColumns, 2, name);
        if (name === 'StudyFolder') assert.deepEqual(ids, [f.extra, f.completed, f.first, f.second]);
        if (name === 'Search') assert.deepEqual(new Set(ids), new Set([f.first, f.extra, f.completed]), 'search excludes nonmatching sets');
        if (name === 'SetDetail') {
          const own = f.store.getState().cards.filter(card => card.setId === f.first);
          assert.deepEqual(ids, [own[1].id, own[2].id], 'both search and level filter the cards in their registered order');
        }
        const preferences = f.store.getState().preferences;
        const content = { folders: f.store.getState().folders, sets: f.store.getState().sets, cards: f.store.getState().cards };
        const footerLabels = tree => nodes(tree).filter(node => node.type === 'Pressable' && node.props.accessibilityLabel?.includes('카드')).map(node => node.props.accessibilityLabel);
        const footer = footerLabels(list.props.ListFooterComponent);
        for (const [layout, columns] of [['list', 1], ['grid', 2]]) {
          await chooseLayout(tree, layout);
          tree = screen.render(props);
          const updated = nodes(tree).find(node => node.type === 'FlatList');
          assert.equal(updated.props.numColumns, columns, name);
          assert.deepEqual(updated.props.data.map(item => item.id), ids, `${name} keeps the same items and order`);
          assert.deepEqual(footerLabels(updated.props.ListFooterComponent), footer, 'unfiled sets keep their order and summaries');
          const selector = component(tree, 'CollectionLayoutToggle');
          const control = selector.type(selector.props);
          assert.deepEqual(accessible(control, 'radio', '목록 보기').accessibilityState, { checked: layout === 'list' });
          assert.deepEqual(accessible(control, 'radio', '그리드 보기').accessibilityState, { checked: layout === 'grid' });
          assert.deepEqual(f.store.getState().preferences, { ...preferences, collectionLayout: layout }, 'sort preferences survive the layout change');
          assert.deepEqual({ folders: f.store.getState().folders, sets: f.store.getState().sets, cards: f.store.getState().cards }, content);
          if (name === 'Search' || name === 'SetDetail') assert.equal(nodes(tree).find(node => node.type === 'Field').props.value, 'a');
          if (name === 'SetDetail') assert.equal(nodes(tree).find(node => node.type === 'Chips').props.value, 'forgetting');
        }
      } finally { screen.cleanup(); }
    });
  }
});

test('an empty set shows no recall text with an empty bar and no NaN', async () => {
  const f = await fixture();
  const emptySet = await f.store.saveSet(undefined, { title: '빈 세트' }, [item('temp')]);
  await f.store.deleteCard(f.store.getState().cards.find(card => card.setId === emptySet).id);
  const tile = screenHarness(f.store, 'SetTile');
  const detail = screenHarness(f.store, 'SetDetail');
  try {
    const set = f.store.getState().sets.find(item => item.id === emptySet);
    const tileTree = tile.render({ set, tally: types.EMPTY_RECALL_TALLY, nav: { go() {} } });
    const pressable = nodes(tileTree).find(node => node.type === 'Pressable');
    const summary = pressable.props.children[0]({ pressed: false });
    assert.equal(pressable.props.accessibilityLabel, `${set.title} 세트 열기, 카드 0장`);
    const rendered = summary.type(summary.props);
    assert.equal(nodes(rendered).find(node => node.type === 'Progress').props.tally.average, undefined);
    assert.ok(!/기억 확률|새 카드 \d|\d점/.test(text(rendered)));
    assert.ok(!text(rendered).includes('NaN'));
    const tree = detail.render({ setId: emptySet, nav: { go() {}, back() {} } });
    const header = nodes(tree).find(node => node.type === 'FlatList').props.ListHeaderComponent;
    assert.ok(!/기억 확률|\d점/.test(text(header)));
    const bar = nodes(header).find(node => node.props?.accessibilityRole === 'progressbar');
    assert.deepEqual(bar.props.accessibilityValue, { min: 0, max: 100, now: 0 });
    assert.ok(!text(header).includes('NaN'));
  } finally { tile.cleanup(); detail.cleanup(); }
});

test('a set of new cards shows 새 카드 N장 and a set mixing new and rated cards shows both', async () => {
  const f = await fixture();
  const tile = screenHarness(f.store, 'SetTile');
  try {
    const labelOf = (setId, tally) => {
      const tree = tile.render({ set: f.store.getState().sets.find(item => item.id === setId), tally, nav: { go() {} } });
      const pressable = nodes(tree).find(node => node.type === 'Pressable');
      const summary = pressable.props.children[0]({ pressed: false });
      return [pressable.props.accessibilityLabel, text(summary.type(summary.props))];
    };
    const tallyOf = setId => types.recallTally(f.store.getState().cards.filter(card => card.setId === setId), Date.now());
    const [newLabel, newText] = labelOf(f.second, tallyOf(f.second));
    assert.equal(newLabel, '수학 세트 열기, 카드 1장, 새 카드 1장');
    assert.ok(newText.includes('새 카드 1장') && !newText.includes('기억 확률'));
    assert.equal(labelOf(f.first, tallyOf(f.first))[0], '영어 세트 열기, 카드 2장, 기억 확률 100% · 새 카드 1장');
  } finally { tile.cleanup(); }
});

test('set library level filters use the average level and exclude empty and all-new sets', async () => {
  const f = await fixture();
  const emptySet = await f.store.saveSet(undefined, { title: '빈 세트', folderId: f.folder }, [item('temp')]);
  await f.store.deleteCard(f.store.getState().cards.find(card => card.setId === emptySet).id);
  await f.store.updateCard(f.store.getState().cards.find(card => card.setId === f.second).id, { memory: FADING() });
  const screen = screenHarness(f.store, 'SetLibrary');
  const props = { folderId: f.folder, nav: { go() {}, back() {} } };
  const idsFor = label => {
    let tree = screen.render(props);
    nodes(tree).find(node => node.type === 'Pressable' && text(node) === label).props.onPress();
    tree = screen.render(props);
    return nodes(tree).find(node => node.type === 'FlatList').props.data.map(item => item.id).sort();
  };
  try {
    assert.deepEqual(idsFor('전체'), [f.first, f.second, emptySet].sort());
    assert.deepEqual(idsFor('잊어 가는 중'), [], 'the empty set matches nothing');
    assert.deepEqual(idsFor('흐려지는 중'), [f.second]);
    assert.deepEqual(idsFor('잘 기억함'), [f.first], 'new cards do not count toward the average');
    const labels = nodes(screen.render(props)).filter(node => node.type === 'Pressable').map(text);
    assert.ok(!labels.includes('학습 중') && !labels.includes('완료'));
  } finally { screen.cleanup(); }
});

test('set detail shows a recall badge per card, filters by level and never writes progress', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'SetDetail');
  const props = { setId: f.first, nav: { go() {}, back() {} } };
  try {
    let tree = screen.render(props);
    const list = nodes(tree).find(node => node.type === 'FlatList');
    const cards = list.props.data;
    const badges = cards.map(card => {
      const row = list.props.renderItem({ item: card });
      assert.ok(!nodes(row).some(node => node.props?.accessibilityRole === 'checkbox'), 'no learned checkbox');
      const badge = nodes(row).find(node => node.type === 'RecallBadge').props;
      return [badge.card.id, types.recallPercent(badge.card, badge.now)];
    });
    assert.deepEqual(badges, [[f.ids[0], 100], [f.ids[1], undefined]]);
    const chips = nodes(tree).find(node => node.type === 'Chips');
    assert.deepEqual(chips.props.options.map(option => option[1]), ['전체 2', '잊어 가는 중', '흐려지는 중', '잘 기억함']);
    for (const [value, ids] of [['remembered', [f.ids[0]]], ['forgetting', []], ['fading', []]]) {
      chips.props.onChange(value);
      tree = screen.render(props);
      assert.deepEqual(nodes(tree).find(node => node.type === 'FlatList').props.data.map(card => card.id), ids, value);
    }
  } finally { screen.cleanup(); }
});

test('a folder quiz asks every card of the folder and returns to it', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'Quiz');
  let exits = 0;
  const props = { folderId: f.folder, onExit: () => exits++ };
  try {
    for (let i = 0; i < 3; i++) {
      const tree = screen.render(props);
      assert.ok(text(tree).includes(`문제 ${i + 1}/3`));
      assert.ok(text(tree).includes('전체 학습'), 'the folder title is shown');
      nodes(tree).find(node => node.props?.accessibilityRole === 'radio').props.onPress();
      await tick();
      button(screen.render(props), i === 2 ? '결과 보기' : '다음 문제').onPress();
    }
    const answered = f.store.getState().cards.filter(card => card.memory).map(card => card.id);
    assert.deepEqual(answered.sort(), [...f.ids].sort(), 'only the folder cards were scored');
    button(screen.render(props), '폴더로 돌아가기').onPress();
    assert.equal(exits, 1);
  } finally { screen.cleanup(); }
});

test('a folder offers its often-wrong cards only when it has some, and the quiz asks just those', async () => {
  const f = await fixture();
  const folder = screenHarness(f.store, 'SetLibrary');
  const studyFolder = screenHarness(f.store, 'StudyFolder');
  const quiz = screenHarness(f.store, 'Quiz');
  let destination;
  const folderProps = { folderId: f.folder, nav: { go: route => { destination = route; }, back() {} } };
  const offer = tree => nodes(tree).find(node => node.type === 'Button' && node.props.title.startsWith('자주 틀리는 카드'));
  const [weak] = f.ids;
  try {
    assert.equal(offer(folder.render(folderProps)), undefined);
    await f.store.updateCard(weak, { memory: { ...FORGETTING(), lapses: 3 } });
    const start = offer(folder.render(folderProps));
    assert.equal(start.props.title, '자주 틀리는 카드 1장');
    assert.equal(offer(studyFolder.render(folderProps)), undefined, 'only the library folder offers it');
    start.props.onPress();
    assert.deepEqual(destination, { type: 'folder-quiz', folderId: f.folder, mode: 'choice', oftenWrong: true });

    const props = { folderId: f.folder, oftenWrong: true, onExit() {} };
    const tree = quiz.render(props);
    assert.ok(text(tree).includes('문제 1/1') && text(tree).includes('3번 잊음') && text(tree).includes('자주 틀리는 카드'));
    assert.equal(nodes(tree).filter(node => node.props?.accessibilityRole === 'radio').length, 3, 'choices come from the whole folder');
    button(tree, '모르겠어요').onPress();
    await tick();
    assert.ok(text(quiz.render(props)).includes('4번 잊음'));
    button(quiz.render(props), '결과 보기').onPress();
    // The card no longer qualifies, but this visit still asks it.
    await f.store.updateCard(weak, { memory: { ...REMEMBERED(), lapses: 4 } });
    assert.equal(offer(folder.render(folderProps)), undefined);
    button(quiz.render(props), '전체 다시 풀기').onPress();
    assert.ok(text(quiz.render(props)).includes('문제 1/1'));
  } finally { folder.cleanup(); studyFolder.cleanup(); quiz.cleanup(); }
});

for (const name of ['Quiz', 'ListQuiz']) {
  // Three cards in one set and "early" in another, which holds none of the cards still to ask.
  const resumed = async earlier => {
    const { store } = storeHarness();
    await store.switchUser(null);
    const make = term => ({ termRichText: `<p>${term}</p>`, definitionRichText: `<p>- ${term}A</p><p>- ${term}B</p>` });
    await store.saveSet(undefined, { title: '앞' }, [make('early')]);
    await store.saveSet(undefined, { title: '뒤' }, ['one', 'two', 'three'].map(make));
    const id = term => store.getState().cards.find(card => card.termRichText === `<p>${term}</p>`).id;
    const screen = screenHarness(store, name);
    const none = { right: [], wrong: [], unknown: [] };
    const props = { today: { bundle: 'choice', ids: [id('two'), id('three')], answeredEarlier: { ...none, ...earlier(id) } }, onExit() {} };
    const giveUp = async nextTitle => {
      button(screen.render(props), '모르겠어요').onPress();
      await tick();
      button(screen.render(props), nextTitle).onPress();
    };
    return { screen, render: () => screen.render(props), giveUp };
  };

  test(`${name} of a bundle left halfway counts on, and its result and retry take in the earlier wrong answers`, async () => {
    const { screen, render, giveUp } = await resumed(id => ({ right: [id('one')], wrong: [id('early')] }));
    try {
      let tree = render();
      assert.ok(text(tree).includes('문제 3/4') && text(tree).includes('정답 1개') && !text(tree).includes('이번 정답'));
      assert.deepEqual(accessible(tree, 'progressbar', '테스트 진행').accessibilityValue, { min: 0, max: 4, now: 3 });
      await giveUp('다음 문제');
      assert.ok(text(render()).includes('문제 4/4'));
      await giveUp('결과 보기');
      tree = render();
      assert.equal(component(tree, 'ResultRing').props.label, '1/4');
      assert.ok(text(tree).includes('4문제 중 1문제') && text(tree).includes('early'));
      assert.equal(text(tree).split('모르겠어요').length - 1, 2, 'the earlier card does not claim an answer');
      button(tree, '틀린 문제 다시 풀기').onPress();
      assert.ok(text(render()).includes('문제 1/3'));
      for (const title of ['다음 문제', '다음 문제', '결과 보기']) await giveUp(title);
      button(render(), '전체 다시 풀기').onPress();
      assert.ok(text(render()).includes('문제 1/4'));
    } finally { screen.cleanup(); }
  });

  test(`${name} says when it does not know how earlier answers went`, async () => {
    const { screen, render, giveUp } = await resumed(id => ({ right: [id('one')], unknown: [id('early')] }));
    try {
      assert.ok(text(render()).includes('문제 3/4') && text(render()).includes('이번 정답 0개'));
      await giveUp('다음 문제');
      await giveUp('결과 보기');
      const result = text(render());
      assert.ok(result.includes('3문제 중 1문제') && result.includes('앞서 푼 1문제는 맞았는지 기록이 없어 뺐어요'));
    } finally { screen.cleanup(); }
  });
}

test('quiz scores each card once per screen visit, even after "전체 다시 풀기"', async () => {
  const { store } = storeHarness();
  await store.switchUser(null);
  const setId = await store.saveSet(undefined, { title: '퀴즈' }, ['one', 'two', 'three', 'four'].map(term =>
    ({ termRichText: `<p>${term}</p>`, definitionRichText: `<p>${term} meaning</p>` })));
  const screen = screenHarness(store, 'Quiz');
  const props = { setId, onExit() {} };
  const scores = () => store.getState().cards.filter(card => card.setId === setId).map(card => card.memory?.reps);
  const answerAll = async () => {
    for (let i = 0; i < 4; i++) {
      // Pick the right answer so a second scoring would raise the score.
      const tree = screen.render(props);
      const prompt = nodes(tree).find(node => node.props?.accessibilityLabel === '문제');
      const term = nodes(prompt).find(node => node.type?.name === 'CardPreview').props.html.match(/<p>(\w+) meaning/)[1];
      nodes(tree).find(node => node.props?.accessibilityRole === 'radio' &&
        node.props.accessibilityLabel.endsWith(`, ${term}`)).props.onPress();
      await tick();
      button(screen.render(props), i === 3 ? '결과 보기' : '다음 문제').onPress();
    }
  };
  try {
    await answerAll();
    const first = scores();
    assert.deepEqual(first, [1, 1, 1, 1]);
    button(screen.render(props), '전체 다시 풀기').onPress();
    await answerAll();
    assert.deepEqual(scores(), first);
  } finally { screen.cleanup(); }
});

// How each quiz answers the question on screen, right or wrong.
const quizKinds = {
  Quiz: (screen, props, tree, card) => right => {
    const term = card.termRichText.replace(/<[^>]+>/g, '');
    nodes(tree).find(node => node.props?.accessibilityRole === 'radio' &&
      node.props.accessibilityLabel.endsWith(`, ${term}`) === right).props.onPress();
  },
  ListQuiz: (screen, props, tree, card) => right => {
    const own = card.definitionRichText.match(/- \w+/g).map(line => line.slice(2));
    const boxes = nodes(tree).filter(node => node.props?.accessibilityRole === 'checkbox');
    const targets = boxes.filter(node => own.includes(node.props.accessibilityLabel) === right).slice(0, own.length);
    for (const { props: { accessibilityLabel } } of targets)
      nodes(screen.render(props)).find(node => node.props?.accessibilityLabel === accessibilityLabel).props.onPress();
    button(screen.render(props), `확인 (${own.length}/${own.length})`).onPress();
  },
};
for (const [name, answerWith] of Object.entries(quizKinds)) {
  test(`${name} retries only the wrong answers, counts rounds, scores first answers only and finishes once`, async () => {
    const { store } = storeHarness();
    await store.switchUser(null);
    const setId = await store.saveSet(undefined, { title: '퀴즈' }, ['one', 'two', 'three'].map(term =>
      ({ termRichText: `<p>${term}</p>`, definitionRichText: `<p>- ${term}A</p><p>- ${term}B</p>` })));
    const screen = screenHarness(store, name);
    let finishes = 0;
    const props = { setId, onExit() {}, onFinished: () => finishes++ };
    const reviews = [];
    const recordReview = store.recordReview.bind(store);
    store.recordReview = (id, answer) => { reviews.push([id, answer.kind]); return recordReview(id, answer); };
    const wrongId = store.getState().cards.find(card => card.setId === setId).id;
    const play = async (count, round, allRight) => {
      for (let i = 0; i < count; i++) {
        const tree = screen.render(props);
        assert.ok(text(tree).includes(`문제 ${i + 1}/${count}`) && text(tree).includes(`${round}회차`));
        const prompt = nodes(tree).find(node => node.props?.accessibilityLabel?.startsWith('문제'));
        const html = nodes(prompt).find(node => node.type?.name === 'CardPreview').props.html;
        const card = store.getState().cards.find(card => card.termRichText === html || card.definitionRichText === html);
        answerWith(screen, props, tree, card)(allRight || card.id !== wrongId);
        await tick();
        button(screen.render(props), i === count - 1 ? '결과 보기' : '다음 문제').onPress();
      }
      return screen.render(props);
    };
    try {
      let result = await play(3, 1, false);
      const ring = component(result, 'ResultRing').props;
      assert.deepEqual([ring.percent, ring.label], [67, '2/3']);
      assert.ok(text(result).includes('테스트를 마쳤어요') && text(result).includes('3문제 중 2문제'));
      assert.ok(text(result).includes('내 답: '), 'the wrong answer is listed');
      button(result, '틀린 문제 다시 풀기').onPress();
      result = await play(1, 2, true);
      assert.ok(text(result).includes('모두 맞혔어요!') && text(result).includes('테스트 2회차'));
      assert.equal(button(result, '틀린 문제 다시 풀기').disabled, true);
      button(result, '전체 다시 풀기').onPress();
      await play(3, 1, true);
      assert.equal(reviews.length, 3, 'retries are not scored');
      assert.equal(new Set(reviews.map(([id]) => id)).size, 3);
      assert.equal(finishes, 1);
    } finally { screen.cleanup(); }
  });
}

for (const [name, grade] of [['Quiz', { kind: 'choice', correct: false }], ['ListQuiz', { kind: 'list', hits: 0, total: 2 }]]) {
  test(`${name} counts "모르겠어요" as a wrong answer, dropping unsubmitted picks, and asks the card again`, async () => {
    const { store } = storeHarness();
    await store.switchUser(null);
    const setId = await store.saveSet(undefined, { title: '퀴즈' }, ['one', 'two', 'three'].map(term =>
      ({ termRichText: `<p>${term}</p>`, definitionRichText: `<p>- ${term}A</p><p>- ${term}B</p>` })));
    const screen = screenHarness(store, name);
    const props = { setId, onExit() {} };
    const reviews = [];
    store.recordReview = async (id, answer) => { reviews.push({ ...answer }); };
    try {
      for (let i = 0; i < 3; i++) {
        if (name === 'ListQuiz') nodes(screen.render(props)).find(node => node.props?.accessibilityRole === 'checkbox').props.onPress();
        button(screen.render(props), '모르겠어요').onPress();
        await tick();
        const tree = screen.render(props);
        assert.ok(!text(tree).includes('아쉬워요'));
        assert.ok(nodes(tree).some(node => / ?(놓친 )?정답$/.test(node.props?.accessibilityLabel ?? '')), 'the answer is shown');
        assert.ok(!nodes(tree).some(node => node.props?.accessibilityLabel?.endsWith(', 오답')));
        assert.equal(button(tree, '모르겠어요').disabled, true, 'a question is answered once');
        button(tree, i === 2 ? '결과 보기' : '다음 문제').onPress();
      }
      const result = screen.render(props);
      assert.deepEqual(reviews, [grade, grade, grade]);
      assert.equal(component(result, 'ResultRing').props.label, '0/3');
      assert.equal(text(result).split('모르겠어요').length - 1, 3, 'the review list says so');
      button(result, '틀린 문제 다시 풀기').onPress();
      assert.ok(text(screen.render(props)).includes('문제 1/3'));
    } finally { screen.cleanup(); }
  });
}

for (const name of ['Quiz', 'ListQuiz']) {
  test(`${name} lets the card be edited once its question is answered, and carries on`, async () => {
    const { store } = storeHarness();
    await store.switchUser(null);
    const setId = await store.saveSet(undefined, { title: '퀴즈' }, ['one', 'two'].map(term =>
      ({ termRichText: `<p>${term}</p>`, definitionRichText: `<p>- ${term}A</p><p>- ${term}B</p><p>- ${term}C</p>` })));
    const screen = screenHarness(store, name);
    const props = { setId, onExit() {} };
    const pencil = tree => nodes(tree).find(node => node.type?.name === 'QuizCardEdit');
    try {
      assert.equal(pencil(screen.render(props)), undefined, 'editing before answering would show the answer');
      button(screen.render(props), '모르겠어요').onPress();
      await tick();
      const { card } = pencil(screen.render(props)).props;
      const other = store.getState().cards.find(item => item.id !== card.id);
      // Both cards now read the same, so no new quiz could be made; the one under way must not break off.
      await store.updateCard(card.id, { termRichText: other.termRichText, definitionRichText: other.definitionRichText });
      const tree = screen.render(props);
      assert.equal(text(tree).includes('다음 테스트부터 반영돼요'), name === 'ListQuiz', 'list choices keep their old text');
      button(tree, '다음 문제').onPress();
      const next = screen.render(props);
      assert.ok(text(next).includes('문제 2/2'));
      assert.equal(pencil(next), undefined);
    } finally { screen.cleanup(); }
  });
}

for (const name of ['Quiz', 'ListQuiz']) {
  test(`${name} goes back to an answered question to edit its card, also from the result`, async () => {
    const { store } = storeHarness();
    await store.switchUser(null);
    const setId = await store.saveSet(undefined, { title: '퀴즈' }, ['one', 'two'].map(term =>
      ({ termRichText: `<p>${term}</p>`, definitionRichText: `<p>- ${term}A</p><p>- ${term}B</p>` })));
    const screen = screenHarness(store, name);
    const props = { setId, onExit() {} };
    const pencil = tree => nodes(tree).find(node => node.type?.name === 'QuizCardEdit');
    const back = tree => component(tree, 'PreviousQuestionButton').props;
    const checked = tree => nodes(tree).filter(node => node.props?.accessibilityState?.checked).length;
    try {
      assert.equal(back(screen.render(props)).disabled, true, 'nothing comes before the first question');
      button(screen.render(props), '모르겠어요').onPress();
      await tick();
      const first = pencil(screen.render(props)).props.card.id;
      button(screen.render(props), '다음 문제').onPress();
      if (name === 'ListQuiz') nodes(screen.render(props)).find(node => node.props?.accessibilityRole === 'checkbox').props.onPress();
      back(screen.render(props)).onPress();
      let tree = screen.render(props);
      assert.ok(text(tree).includes('문제 1/2'));
      assert.equal(pencil(tree).props.card.id, first);
      assert.equal(button(tree, '모르겠어요').disabled, true, 'the answer stands');
      button(tree, '다음 문제').onPress();
      tree = screen.render(props);
      assert.equal(checked(tree), name === 'ListQuiz' ? 1 : 0, 'unsubmitted picks are kept');
      button(tree, '모르겠어요').onPress();
      await tick();
      button(screen.render(props), '결과 보기').onPress();
      button(screen.render(props), '마지막 문제로 돌아가기').onPress();
      tree = screen.render(props);
      assert.ok(text(tree).includes('문제 2/2') && pencil(tree));
    } finally { screen.cleanup(); }
  });
}

test('saving an edit keeps the memory recorded while the editor was open', async () => {
  const { store } = storeHarness();
  await store.switchUser(null);
  const setId = await store.saveSet(undefined, { title: '퀴즈' }, [item('one')]);
  const id = store.getState().cards.find(card => card.setId === setId).id;
  await store.updateCard(id, { memory: FORGETTING() });
  const card = store.getState().cards.find(item => item.id === id);
  const screen = screenHarness(store, 'EditCard');
  let closed = 0;
  const props = { card, onClose: () => closed++ };
  try {
    const tree = screen.render(props);
    assert.ok(!nodes(tree).some(node => node.props?.title === '카드 삭제'));
    nodes(tree).find(node => node.type === 'CardComposer').props.ref.current =
      { flush: async () => ({ ...card, termRichText: '<p>고친 질문</p>' }) };
    await store.recordReview(id, { kind: 'choice', correct: true });
    const { memory } = store.getState().cards.find(item => item.id === id);
    button(screen.render(props), '수정 저장').onPress();
    await tick(); await tick();
    const saved = store.getState().cards.find(item => item.id === id);
    assert.equal(saved.termRichText, '<p>고친 질문</p>');
    assert.deepEqual(saved.memory, memory);
    assert.equal(closed, 1);
  } finally { screen.cleanup(); }
});

// Every look at the clock takes a second, so each turn of work ends after one step and even a small quiz is slow to make.
const slowClock = t => {
  const start = Date.now();
  let looks = 0;
  t.mock.method(Date, 'now', () => start + 1000 * ++looks);
};
const turn = () => new Promise(resolve => setTimeout(resolve, 0));
const loading = tree => nodes(tree).find(node => node.type?.name === 'QuizLoading');
/** Renders until the questions are ready; returns the first tree without the loading screen and the progress shown before it. */
async function waitForQuiz(screen, props) {
  const shown = [];
  for (let i = 0; i < 200; i++) {
    const tree = screen.render(props);
    if (!loading(tree)) return { tree, shown };
    shown.push(loading(tree).props.progress);
    await turn();
  }
  assert.fail('the questions were never ready');
}

for (const name of ['Quiz', 'ListQuiz']) {
  test(`${name} shows how far it is while questions are made, also for a restart, and finishes once`, async t => {
    const f = await fixture();
    const screen = screenHarness(f.store, name);
    let finishes = 0;
    const props = { folderId: f.folder, onExit() {}, onFinished: () => finishes++ };
    for (const id of f.ids) await f.store.updateCard(id, { definitionRichText: `<p>- ${id}A</p><p>- ${id}B</p>` });
    slowClock(t);
    try {
      let { tree, shown } = await waitForQuiz(screen, props);
      assert.deepEqual([...new Set(shown.map(({ made }) => made))], [0, 1, 2, 3]);
      assert.ok(text(tree).includes('문제 1/3'));
      for (let i = 0; i < 3; i++) {
        button(screen.render(props), '모르겠어요').onPress();
        await tick();
        button(screen.render(props), i === 2 ? '결과 보기' : '다음 문제').onPress();
      }
      button(screen.render(props), '틀린 문제 다시 풀기').onPress();
      ({ tree, shown } = await waitForQuiz(screen, props));
      assert.ok(shown.length > 0, 'a retry shows it too');
      assert.ok(text(tree).includes('문제 1/3') && text(tree).includes('2회차'));
      assert.equal(finishes, 1);
    } finally { screen.cleanup(); }
  });
}

test('closing the loading screen leaves the quiz and stops making questions', async t => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'Quiz');
  let exits = 0;
  const props = { folderId: f.folder, onExit: () => exits++ };
  slowClock(t);
  loading(screen.render(props)).props.onExit();
  assert.equal(exits, 1);
  screen.cleanup();
  const looks = Date.now.mock.callCount();
  await turn(); await turn();
  assert.equal(Date.now.mock.callCount(), looks, 'no work is left behind');
});

test('cards and folders deleted while questions are made are handled as during a quiz', async t => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'Quiz');
  const props = { folderId: f.folder, onExit() {} };
  slowClock(t);
  try {
    assert.ok(loading(screen.render(props)));
    await f.store.deleteCard(f.ids[2]);
    const { tree } = await waitForQuiz(screen, props);
    assert.ok(text(tree).includes('문제 1/2'));
  } finally { screen.cleanup(); }
  const other = screenHarness(f.store, 'Quiz');
  try {
    assert.ok(loading(other.render(props)));
    await f.store.deleteFolder(f.folder);
    assert.ok(nodes(other.render(props)).some(node => node.type === 'NoticeDialog' && node.props.title === '테스트할 자료를 찾을 수 없어요'));
  } finally { other.cleanup(); }
});

test('an error while questions are made reaches the screen, where the error notice catches it', async t => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'Quiz');
  const props = { folderId: f.folder, onExit() {} };
  slowClock(t);
  try {
    const state = f.store.getState();
    const broken = { ...state, cards: state.cards.map(card => (card.id === f.ids[1] ? { ...card, termRichText: null } : card)) };
    t.mock.method(f.store, 'getState', () => broken);
    await assert.rejects(waitForQuiz(screen, props), TypeError);
  } finally { screen.cleanup(); }
});

test('the loading screen shows the count, closes, and only moves its cards when motion is allowed', async () => {
  const f = await fixture();
  const screen = screenHarness(f.store, 'QuizLoading');
  let exits = 0;
  const props = { progress: { made: 0, total: 0 }, onExit: () => exits++ };
  try {
    let tree = screen.render(props);
    assert.ok(text(tree).includes('문제를 만들고 있어요'));
    assert.ok(!text(tree).includes('/'), 'no count while the total is unknown');
    props.progress = { made: 320, total: 1299 };
    tree = screen.render(props);
    assert.ok(text(tree).includes('320 / 1,299'));
    assert.deepEqual(accessible(tree, 'progressbar', '문제 준비').accessibilityValue, { min: 0, max: 1299, now: 320 });
    accessible(tree, 'button', '테스트 나가기').onPress();
    assert.equal(exits, 1);
    assert.equal(screen.loops.running, 0, 'cards rest until the setting is known');
    await tick();
    screen.render(props);
    assert.equal(screen.loops.running, 1);
    screen.setReduceMotion(true);
    screen.render(props);
    assert.equal(screen.loops.running, 0);
  } finally { screen.cleanup(); }
});
