const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHarness, seed, tick } = require('./support.cjs');
const { hookRenderer } = require('./hookRenderer.cjs');

test('study shortcuts preserve native button activation, select inputs, and handled modal events', async () => {
  const h = createHarness();
  h.navigator.onLine = false;
  const snapshot = seed.snapshot();
  snapshot.cards.forEach((card) => {
    delete card.learned;
    delete card.familiarity;
  });
  h.storage.set('flashcards_account_v1:user:keyboard', JSON.stringify(snapshot));
  h.store.getState().setUser({ uid: 'keyboard' });
  const renderer = hookRenderer();
  const mockStore = Object.assign((selector) => selector(h.store.getState()), {
    getState: h.store.getState,
  });
  const loader = createHarness({}, h.storage, {
    react: renderer.react,
    [path.join(h.root, 'store/useFlashcardStore.ts')]: {
      useFlashcardStore: mockStore,
    },
  });
  let keydown;
  loader.window.addEventListener = (type, listener) => {
    if (type === 'keydown') keydown = listener;
  };
  loader.window.removeEventListener = () => {};
  const { useStudySession } = loader.load(path.join(h.root, 'hooks/useStudySession.ts'));
  let exits = 0;
  const onExit = () => {
    exits++;
  };
  const render = () => renderer.render(() => useStudySession({ setId: 's1', onExit }));
  const dispatch = (key, tagName = 'DIV', extra = {}) =>
    keydown({
      key,
      target: {
        tagName,
        closest: (selector) => (tagName === 'BUTTON' && selector.includes('button') ? {} : null),
      },
      preventDefault() {},
      ...extra,
    });
  try {
    render();
    dispatch('Enter', 'BUTTON');
    assert.equal(h.store.getState().cards[0].familiarity, undefined);
    dispatch('ArrowRight', 'SELECT');
    assert.equal(render().currentIndex, 0, 'select arrow keys must not change cards');
    dispatch('Escape', 'DIV', { defaultPrevented: true });
    assert.equal(exits, 0, 'Escape already handled by a dialog must not exit study');
    dispatch('ArrowRight', 'BUTTON', {
      target: { tagName: 'BUTTON', closest: (selector) => selector === '[role="dialog"]' ? {} : null },
    });
    assert.equal(render().currentIndex, 0, 'navigation dialogs must not change study cards');
    dispatch('Enter', 'DIV', { isComposing: true });
    assert.equal(h.store.getState().cards[0].familiarity, undefined, 'IME input must not trigger study');
    dispatch(' ', 'BUTTON');
    assert.equal(render().isFlipped, false, 'native button Space is preserved');
    dispatch(' ');
    assert.equal(render().isFlipped, true, 'Space flips the study card');
    const beforeEnter = JSON.stringify(h.store.getState().cards);
    dispatch('Enter');
    await tick();
    assert.equal(JSON.stringify(h.store.getState().cards), beforeEnter, 'Enter no longer marks a card');
    assert.equal(render().currentIndex, 0);
    assert.equal(render().isFlipped, true);
    dispatch('1', 'DIV', { preventDefault: () => assert.fail('1 must be ignored') });
    await tick();
    assert.equal(render().currentIndex, 0);
    dispatch('ArrowRight');
    assert.equal(render().currentIndex, 1, 'study navigation shortcut still works');
    dispatch('2', 'DIV', { preventDefault: () => assert.fail('2 must be ignored') });
    await tick();
    assert.equal(render().isFinishModalOpen, false);
    assert.equal(h.store.getState().cards[1].familiarity, undefined);

    // Unused aliases are removed and modal Escape priority stays intact.
    const session = render();
    assert.equal('handleUnknown' in session, false);
    assert.equal('handleKnow' in session, false);

    dispatch('e');
    assert.equal(render().isEditModalOpen, true);
    render().openDeleteModal();
    render();
    dispatch('Escape');
    assert.equal(render().isDeleteModalOpen, false);
    assert.equal(render().isEditModalOpen, true);

    render().handleNext(); // The last card leads to the result.
    render();
    dispatch('Escape');
    assert.equal(render().isFinishModalOpen, false);
    assert.equal(render().isEditModalOpen, true);

    dispatch('Escape');
    assert.equal(render().isEditModalOpen, false);
    dispatch('Escape');
    assert.equal(exits, 1);
  } finally {
    renderer.cleanup();
  }
});

test('again marks are session-only and restart only those cards', async () => {
  const h = createHarness();
  h.navigator.onLine = false;
  const snapshot = seed.snapshot();
  snapshot.cards.forEach((card) => {
    delete card.learned;
    delete card.familiarity;
  });
  h.storage.set('flashcards_account_v1:user:again', JSON.stringify(snapshot));
  h.store.getState().setUser({ uid: 'again' });
  const renderer = hookRenderer();
  const mockStore = Object.assign((selector) => selector(h.store.getState()), {
    getState: h.store.getState,
  });
  const loader = createHarness({}, h.storage, {
    react: renderer.react,
    [path.join(h.root, 'store/useFlashcardStore.ts')]: { useFlashcardStore: mockStore },
  });
  loader.window.addEventListener = () => {};
  loader.window.removeEventListener = () => {};
  const { useStudySession } = loader.load(path.join(h.root, 'hooks/useStudySession.ts'));
  const render = () => renderer.render(() => useStudySession({ setId: 's1', onExit() {} }));
  try {
    const before = JSON.stringify(h.store.getState().cards);
    let session = render();
    assert.ok(session.sessionCardCount >= 2);
    const [first, second] = session.sessionCards.map((card) => card.id);
    session.handleAgain();
    session = render();
    assert.equal(session.currentIndex, 1);
    assert.equal(session.againCount, 1);
    session.handleAgain();
    session = render();
    assert.equal(session.againCount, 2);
    while (!session.isFinishModalOpen) {
      session.handleNext();
      session = render();
    }
    session.handleRestartAgain();
    session = render();
    assert.deepEqual(Array.from(session.sessionCards, (card) => card.id), [first, second]);
    assert.equal(session.round, 2);
    assert.equal(session.againCount, 0);
    assert.equal(JSON.stringify(h.store.getState().cards), before, 'again marks are never stored');
  } finally {
    renderer.cleanup();
  }
});
