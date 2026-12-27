const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHarness } = require('./support.cjs');
const { hookRenderer } = require('./hookRenderer.cjs');
const { oftenWrongIds } = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));

const DAY = 86400000;
const NOW = Date.UTC(2027, 0, 10);
const card = (id, lapses, { stability = 3, ageDays = 1 } = {}) => {
  const lastReview = NOW - ageDays * DAY;
  return {
    id, setId: 's1', termRichText: `<p>${id}</p>`, definitionRichText: `<p>back ${id}</p>`,
    memory: { stability, difficulty: 5, due: lastReview + Math.round(stability * DAY), lastReview, reps: 9, lapses },
  };
};

test('often-wrong cards were forgotten twice or more and do not last yet', () => {
  const cards = [
    card('once', 1),
    card('twice', 2),
    card('almost lasting', 2, { stability: 20.9 }),
    card('lasting', 5, { stability: 21 }),
    { id: 'new', setId: 's1' },
    { id: 'legacy', setId: 's1', familiarity: 10 },
  ];
  assert.deepEqual(oftenWrongIds(cards, NOW).sort(), ['almost lasting', 'twice']);
});

test('the most forgotten come first, then the least likely recalled, then by id', () => {
  const cards = [card('b', 2), card('a', 2), card('fading', 2, { ageDays: 9 }), card('worst', 4)];
  assert.deepEqual(oftenWrongIds(cards, NOW), ['worst', 'fading', 'a', 'b']);
});

test('at most 20 cards are picked', () => {
  const cards = Array.from({ length: 25 }, (_, i) => card(`c${i}`, i + 2));
  const ids = oftenWrongIds(cards, NOW);
  assert.equal(ids.length, 20);
  assert.equal(ids[0], 'c24');
  assert.equal(ids.at(-1), 'c5');
});

test('the quiz keeps the cards it opened with after answers change their memory', () => {
  const state = {
    folders: [{ id: 'f1', title: 'Folder' }],
    sets: [{ id: 's1', folderId: 'f1', title: 'Set' }],
    cards: [card('weak', 2), card('fine', 0)],
  };
  const renderer = hookRenderer();
  const h = createHarness();
  const loader = createHarness({}, new Map(), {
    react: renderer.react,
    [path.join(h.root, 'store/useFlashcardStore.ts')]: { useFlashcardStore: (selector) => selector(state) },
  });
  const { useQuizSource } = loader.load(path.join(h.root, 'hooks/useQuizSource.ts'));
  const render = () => renderer.render(() => useQuizSource(undefined, undefined, 'f1', true));
  try {
    const opened = render();
    assert.equal(opened.title, '자주 틀리는 카드');
    assert.deepEqual([...opened.onlyIds], ['weak']);
    // Wrong choices still come from the whole folder.
    assert.equal(opened.cards.length, 2);
    state.cards = [card('weak', 2, { stability: 30 }), card('fine', 3)];
    assert.deepEqual([...render().onlyIds], ['weak']);
    state.folders = [];
    assert.equal(render().title, undefined);
  } finally {
    renderer.cleanup();
  }
});
