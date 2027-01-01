const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createRequire } = require('node:module');
const { createHarness } = require('./support.cjs');
const { hookRenderer } = require('./hookRenderer.cjs');
const webRequire = createRequire(path.resolve(__dirname, '../package.json'));
const { createElement } = webRequire('react');
const { renderToStaticMarkup } = webRequire('react-dom/server');

const now = new Date(2026, 11, 27, 12).getTime();
const memory = { stability: 5, difficulty: 5, due: now, lastReview: now, reps: 1, lapses: 0 };

/** The section's real markup for a guest with this library and study log. */
function render(name, { days, folders = [], sets = [], cards = [] }, props = {}) {
  const storage = new Map(days ? [['flashcards_study_log_v1:guest', JSON.stringify({ device: 'p', days })]] : []);
  const state = { user: null, studyLogVersion: 0, folders, sets, cards };
  const h = createHarness({}, storage, {
    [path.join(createHarness().root, 'store/useFlashcardStore.ts')]: { useFlashcardStore: select => select(state) },
    'lucide-react': { ChevronLeft: 'svg', ChevronRight: 'svg' },
    '@/lib/utils': { cn: (...names) => names.filter(Boolean).join(' ') },
  });
  const component = h.load(path.join(h.root, `components/account/${name}.tsx`))[name];
  return renderToStaticMarkup(createElement(component, { now, ...props }));
}
const buttons = html => (html.match(/<button[^>]*>/g) ?? []);
const button = (html, label) => buttons(html).find(tag => tag.includes(`aria-label="${label}"`));

test('without a record the log says how to start one', () => {
  const html = render('StudyLogSection', {});
  assert.match(html, /퀴즈를 풀면 날짜별 기록이 쌓여요/);
  assert.equal(buttons(html).length, 0);
});

test('the log opens on today, with every day named and future days off', () => {
  const html = render('StudyLogSection', { days: { '2026-11-30': { p: [3, 3] }, '2026-12-24': { p: [110, 87] }, '2026-12-27': { p: [40, 30] } } });
  assert.match(html, /2026년 12월/);
  assert.match(html, /aria-live="polite"[^>]*>12월 27일 · 40장 · 정답률 75%</);
  const today = button(html, '12월 27일 · 40장 · 정답률 75%');
  assert.match(today, /aria-current="date"/);
  assert.match(today, /aria-pressed="true"/);
  const past = button(html, '12월 24일 · 110장 · 정답률 79%');
  assert.match(past, /aria-pressed="false"/);
  assert.doesNotMatch(past, /disabled=""|aria-current/);
  assert.match(button(html, '12월 28일 · 푼 카드가 없어요'), /disabled=""/);
  assert.doesNotMatch(button(html, '이전 달'), /disabled=""/);
  assert.match(button(html, '다음 달'), /disabled=""/);
  assert.match(html, /이번 주.*40장 · 정답률 75%.*지난주.*110장 · 정답률 79%/);
});

test('the log cannot turn back past its first month, and hides a last week before it', () => {
  const html = render('StudyLogSection', { days: { '2026-12-27': { p: [1, 0] } } });
  assert.match(button(html, '이전 달'), /disabled=""/);
  assert.doesNotMatch(html, /지난주/);
  assert.ok(button(html, '12월 3일 · 기록이 없어요'));
});

/** The section's elements, kept between renders so that buttons can be pressed. */
function live(name, days) {
  const renderer = hookRenderer();
  const h = createHarness({}, new Map(), {
    react: renderer.react, 'lucide-react': { ChevronLeft: 'svg', ChevronRight: 'svg' },
    '@/lib/utils': { cn: (...names) => names.filter(Boolean).join(' ') },
    [path.join(createHarness().root, 'hooks/useStudyDays.ts')]: { useStudyDays: () => days },
  });
  const component = h.load(path.join(h.root, `components/account/${name}.tsx`))[name];
  return at => elements(renderer.render(() => component({ now: at })));
}
/** Every element below `tree`, also those the section's own (hookless) parts render. */
const elements = tree => !tree || typeof tree !== 'object' ? []
  : Array.isArray(tree) || typeof tree[Symbol.iterator] === 'function' ? [...tree].flatMap(elements)
  : [tree, ...elements(typeof tree.type === 'function' ? tree.type(tree.props) : tree.props.children)];

test('back on this month, the calendar follows today into the next one', () => {
  const show = live('StudyLogSection', { '2026-11-30': { p: [3, 3] } });
  const press = (all, label) => all.find(({ props }) => props['aria-label'] === label).props.onClick();
  const title = all => all.find(({ type }) => type === 'h3').props.children;
  press(show(now), '이전 달');
  assert.equal(title(show(now)), '2026년 11월');
  press(show(now), '다음 달');
  assert.equal(title(show(now)), '2026년 12월');
  assert.equal(title(show(new Date(2027, 0, 1, 0, 1).getTime())), '2027년 1월');
});

test('today keeps its own mark on every color, also while another day is picked', () => {
  const show = live('StudyLogSection', { '2026-12-26': { p: [5, 5] }, '2026-12-27': { p: [200, 150] } });
  const marked = () => show(now).filter(({ props }) => props['data-today-mark'] !== undefined).length;
  const cell = date => show(now).find(({ props }) => props['aria-label']?.startsWith(`12월 ${date}일`));
  assert.equal(marked(), 1);
  cell(26).props.onClick();
  assert.equal(cell(26).props['aria-pressed'], true);
  assert.equal(marked(), 1);
  assert.equal(elements(cell(27).props.children).filter(({ props }) => props['data-today-mark'] !== undefined).length, 1);
});

test('folders open from their row; cards outside every folder have nothing to open', () => {
  const library = {
    folders: [{ id: 'f1', title: '행정학', createdAt: 1 }],
    sets: [{ id: 's1', folderId: 'f1', title: 's', createdAt: 1, updatedAt: 1 }, { id: 's2', folderId: null, title: 's', createdAt: 1, updatedAt: 1 }],
    cards: [{ id: 'a', setId: 's1', memory }, { id: 'b', setId: 's1' }, { id: 'c', setId: 's2' }],
  };
  const html = render('FolderProgressSection', library, { onNavigateFolder() {} });
  assert.equal(buttons(html).length, 1);
  assert.match(html, /<button.*행정학.*기억 확률 100%.*본 카드 1 \/ 2.*<\/button>.*폴더 없음.*아직 시작하지 않았어요 · 1장/s);
  assert.match(html, /aria-valuenow="50"/);
  assert.equal(render('FolderProgressSection', {}, { onNavigateFolder() {} }), '');
});
