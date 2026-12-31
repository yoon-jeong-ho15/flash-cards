const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');
const React = require('react');
const { act } = React;
const { harness, deferred, item, tick, user } = require('./helpers.cjs');

const source = esbuild.buildSync({
  entryPoints: [path.resolve(__dirname, '../src/ui/SetEditor.tsx')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  external: [
    'react', 'react-native', 'expo-crypto', '../platform/runtime',
    './theme', './Typography', './kit', './CardComposer', './CardOrderSheet', './FolderPicker', './Icon',
  ],
}).outputFiles[0].text;

async function fixture(t) {
  const dom = new JSDOM('<div id="app"></div>');
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { createRoot } = require('react-dom/client');
  let root;

  const { store, storage, durable } = harness();
  const uid = 'author';
  await store.switchUser(user(uid));
  const setId = await store.saveSet(undefined, { title: 'Original' }, [item()]);
  const key = store.draftKey(setId);
  const guard = { current: null };
  const events = [];
  const errors = [];
  const alerts = [];
  const timers = new Map();
  const listeners = new Set();
  const pressables = new Map();
  let nextTimer = 0;
  let nextCard;
  let flushError = null;
  let nextUUID = 0;
  let orderSheet;
  let composer;
  const passthrough = ({ children }) => children;
  const hidden = () => null;
  const Button = ({ title, disabled, busy, onPress }) =>
    React.createElement('button', { disabled: disabled || busy, onClick: onPress }, title);
  const NoticeDialog = ({ buttons }) =>
    React.createElement(React.Fragment, null, buttons.map((button) =>
      React.createElement('button', { key: button.text, onClick: button.onPress }, button.text)));
  const CardComposer = React.forwardRef(({ card, onChange }, ref) => {
    composer = { card, onChange };
    React.useImperativeHandle(ref, () => ({
      async flush() {
        events.push('flush');
        if (flushError) throw flushError;
        const value = nextCard ? { ...card, ...nextCard } : card;
        onChange(value);
        return value;
      },
    }));
    return null;
  });
  const stop = () => {
    if (root) {
      act(() => root.unmount());
      root = null;
    }
  };
  t.after(() => {
    stop();
    dom.window.close();
    globalThis.window = previousWindow;
    globalThis.document = previousDocument;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  });

  const mocks = {
    react: React,
    'react-native': {
      View: passthrough, ScrollView: passthrough,
      Pressable: ({ accessibilityLabel, disabled, onPress, children }) => {
        pressables.set(accessibilityLabel, { onPress });
        return React.createElement('button', { 'aria-label': accessibilityLabel, disabled, onClick: onPress }, children);
      },
      AppState: { addEventListener: (_event, listener) => {
        listeners.add(listener);
        return { remove: () => listeners.delete(listener) };
      } },
    },
    'expo-crypto': { randomUUID: () => `new${++nextUUID}` },
    '../platform/runtime': {
      store,
      useStore: () => React.useSyncExternalStore(store.subscribe, store.getState, store.getState),
    },
    './theme': { useUI: () => ({ colors: {}, s: {} }) },
    './Typography': { Text: passthrough },
    './kit': {
      Button, NoticeDialog, Empty: hidden, Field: hidden, Sheet: passthrough,
      showDialog: (_title, _message, buttons) => alerts.push(buttons),
      showError: (error) => errors.push(error.message),
      attempt: async (action) => {
        try { await action(); } catch (error) { errors.push(error.message); }
      },
    },
    './CardComposer': { CardComposer },
    './CardOrderSheet': { CardOrderSheet: (props) => { orderSheet = props; return null; } },
    './FolderPicker': { FolderPicker: hidden },
    './Icon': { Icon: hidden },
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', 'setTimeout', 'clearTimeout', source)(
    (name) => mocks[name] ?? require(name), module, module.exports,
    (callback, delay) => {
      const id = ++nextTimer;
      timers.set(id, { callback: () => { timers.delete(id); callback(); }, delay });
      return id;
    },
    (id) => timers.delete(id),
  );

  const { save, writeDraft, removeDraft } = storage;
  storage.save = async (...args) => {
    events.push('write set');
    await save(...args);
  };
  storage.writeDraft = async (...args) => {
    events.push('write draft');
    await writeDraft(...args);
  };
  storage.removeDraft = async (...args) => {
    events.push('remove draft');
    await removeDraft(...args);
  };

  return {
    store, storage, durable: () => durable(uid), key, setId, events, errors, timers, listeners,
    mount: () => act(async () => {
      root = createRoot(dom.window.document.getElementById('app'));
      root.render(React.createElement(module.exports.SetEditor, {
        setId, guard,
        onClose: () => events.push('close'),
        onSaved: () => events.push('saved'),
      }));
    }),
    stop,
    press: (label) => act(async () => {
      const button = [...dom.window.document.querySelectorAll('button')]
        .find((button) => button.getAttribute('aria-label') === label || button.textContent === label);
      assert.ok(button, label);
      assert.equal(button.disabled, false, `${label} is enabled`);
      button.click();
      await tick();
    }),
    /** Two taps on the same rendered button, the second before React shows it disabled. */
    pressTwice: (label, wait) => act(async () => {
      const { onPress } = pressables.get(label);
      onPress();
      await wait?.();
      onPress();
      await tick();
    }),
    leave: (label) => act(async () => {
      guard.current();
      const action = alerts.at(-1)?.find((button) => button.text === label);
      assert.ok(action, label);
      action.onPress();
      await tick();
    }),
    /** Answers the dialog on screen. */
    answer: (label) => act(async () => {
      const action = alerts.at(-1)?.find((button) => button.text === label);
      assert.ok(action, label);
      action.onPress?.();
      await tick();
    }),
    reorder: (order) => act(async () => {
      await orderSheet.onSave(order(orderSheet.cards.map((card) => card.id)));
      orderSheet.onClose();
    }),
    changeCard: (term) => act(() => composer.onChange({ ...composer.card, ...item(term) })),
    editorCard: () => composer.card,
    failFlush: (error) => { flushError = error; },
    flushWith: (term) => { nextCard = item(term); },
    appState: (status) => act(async () => {
      for (const listener of listeners) listener(status);
      await tick();
    }),
  };
}

async function seedDraft(h) {
  const value = {
    title: 'Recovered', description: '', folderId: null,
    cards: [{ ...h.store.getState().cards[0], ...item('restored body') }],
    savedAt: 42,
  };
  await h.store.writeDraft(h.key, value);
  h.events.length = 0;
}

test('restore waits for a decision, then saves the latest edit on debounce, background and unmount', async (t) => {
  const h = await fixture(t);
  await seedDraft(h);
  const originalDraft = await h.storage.readDraft(h.key);
  await h.mount();
  assert.equal(h.timers.size, 0);
  await h.appState('background');
  assert.deepEqual(await h.storage.readDraft(h.key), originalDraft);

  await h.press('임시 저장본 복원');
  assert.equal(h.editorCard().termRichText, '<p>restored body</p>');
  const oldTimer = [...h.timers.values()][0];
  h.changeCard('debounced edit');
  const [timer] = h.timers.values();
  assert.equal(h.timers.size, 1);
  assert.equal(timer.delay, 1000);
  await act(async () => { oldTimer.callback(); await tick(); });
  assert.deepEqual(h.events, []);
  await act(async () => { timer.callback(); await tick(); });
  assert.equal((await h.store.readDraft(h.key)).cards[0].termRichText, '<p>debounced edit</p>');

  h.changeCard('background edit');
  await h.appState('active');
  assert.equal(h.events.length, 1);
  await h.appState('background');
  assert.equal((await h.store.readDraft(h.key)).cards[0].termRichText, '<p>background edit</p>');

  h.changeCard('unmount edit');
  h.stop();
  await tick();
  assert.equal(h.timers.size, 0);
  assert.equal(h.listeners.size, 0);
  assert.equal((await h.store.readDraft(h.key)).cards[0].termRichText, '<p>unmount edit</p>');
});

test('discarding a recovery keeps the original set and leaves no draft on exit', async (t) => {
  const h = await fixture(t);
  await seedDraft(h);
  await h.mount();
  await h.press('임시 저장본 버리기');
  assert.equal(h.editorCard().termRichText, '<p>질문</p>');
  assert.equal(h.timers.size, 0);
  await h.appState('background');
  h.stop();
  await tick();
  assert.equal(await h.store.readDraft(h.key), null);
  assert.deepEqual(h.events, ['remove draft']);
});

test('discard and leave deletes after an in-flight draft write and blocks later callbacks', async (t) => {
  const h = await fixture(t);
  await h.mount();
  h.changeCard('discard me');
  const [timer] = h.timers.values();
  const [background] = h.listeners;
  const pendingWrite = deferred();
  const { writeDraft } = h.storage;
  h.storage.writeDraft = async (...args) => {
    await pendingWrite.promise;
    await writeDraft(...args);
  };

  await h.appState('background');
  await h.leave('변경 버리기');
  assert.equal(h.timers.size, 0);
  await h.appState('inactive');
  await act(async () => {
    timer.callback();
    pendingWrite.resolve();
    await tick();
  });
  h.stop();
  background('background');
  await tick();
  assert.equal(await h.store.readDraft(h.key), null);
  assert.deepEqual(h.events, ['write draft', 'remove draft', 'close']);
});

test('save draft and leave flushes the editor before persisting and closing', async (t) => {
  const h = await fixture(t);
  await h.mount();
  h.changeCard('edited');
  h.flushWith('latest from editor');
  await h.leave('임시 저장 후 나가기');
  assert.deepEqual(h.events, ['flush', 'write draft', 'close']);
  assert.equal((await h.store.readDraft(h.key)).cards[0].termRichText, '<p>latest from editor</p>');
});

test('successful final save flushes first and removes drafts queued during the save', async (t) => {
  const h = await fixture(t);
  await seedDraft(h);
  await h.mount();
  await h.press('임시 저장본 복원');
  h.flushWith('final body');
  const pendingSave = deferred();
  const { save } = h.storage;
  h.storage.save = async (...args) => {
    await pendingSave.promise;
    await save(...args);
  };

  await h.press('세트 저장');
  assert.deepEqual(h.events, ['flush']);
  const [timer] = h.timers.values();
  await h.appState('background');
  await act(async () => { pendingSave.resolve(); await tick(); });
  assert.equal(h.timers.size, 0);
  await act(async () => { timer.callback(); await tick(); });
  h.stop();
  await tick();
  const saved = h.durable();
  assert.equal(saved.cards[0].termRichText, '<p>final body</p>');
  assert.equal(await h.store.readDraft(h.key), null);
  assert.deepEqual(h.events, ['flush', 'write set', 'write draft', 'remove draft', 'saved']);
});

test('failed final save persists the flushed edits for recovery before closing the editor', async (t) => {
  const h = await fixture(t);
  await h.mount();
  h.flushWith('keep after failure');
  h.storage.save = async () => { throw new Error('set write failed'); };

  await h.press('세트 저장');
  assert.deepEqual(h.errors, ['set write failed']);
  assert.deepEqual(h.events, ['flush', 'write draft']);
  assert.equal((await h.store.readDraft(h.key)).cards[0].termRichText, '<p>keep after failure</p>');
  assert.equal(h.store.getState().cards[0].termRichText, '<p>질문</p>');
  h.stop();
  await tick();

  await h.mount();
  await h.press('임시 저장본 복원');
  assert.equal(h.editorCard().termRichText, '<p>keep after failure</p>');
});

/** Opens the editor on a set of cards A, B and C and reads the saved card order back. */
async function threeCardEditor(t) {
  const h = await fixture(t);
  await h.store.saveSet(h.setId, { title: 'Original' }, ['A', 'B', 'C'].map((term) => item(term)));
  await h.mount();
  return {
    ...h,
    manage: async (action) => { await h.press('카드 순서 및 관리'); await h.press(action); },
    current: () => h.editorCard().termRichText.replace(/<[^>]+>/g, ''),
    savedTerms: async () => {
      await h.press('세트 저장');
      assert.deepEqual(h.errors, []);
      return [...h.store.getState().cards].sort((a, b) => a.order - b.order)
        .map((card) => card.termRichText.replace(/<[^>]+>/g, ''));
    },
  };
}

test('moving between cards keeps the edit still held by the editor', async (t) => {
  const h = await threeCardEditor(t);
  h.flushWith('A edited');
  await h.press('다음 카드');
  assert.equal(h.current(), 'B');
  h.flushWith('B');
  await h.press('카드 3, C');
  assert.equal(h.current(), 'C');
  h.flushWith('C');
  await h.press('이전 카드');
  assert.equal(h.current(), 'B');
  h.flushWith('B');
  assert.deepEqual(await h.savedTerms(), ['A edited', 'B', 'C']);
});

test('a second tap before the screen updates does not read the editor again', async (t) => {
  const h = await threeCardEditor(t);
  h.events.length = 0;
  await h.pressTwice('카드 3, C');
  assert.deepEqual(h.events, ['flush']);
  assert.equal(h.current(), 'C');
  await h.press('이전 카드');
  assert.equal(h.current(), 'B');
});

test('nor does a tap after the text was read but before the next card is shown', async (t) => {
  const h = await threeCardEditor(t);
  h.events.length = 0;
  await h.pressTwice('카드 3, C', tick);
  assert.deepEqual(h.events, ['flush']);
  assert.equal(h.current(), 'C');
});

test('cards can be changed again after the editor could not be read', async (t) => {
  const h = await threeCardEditor(t);
  h.failFlush(new Error('not ready'));
  await h.press('카드 3, C');
  assert.deepEqual(h.errors, ['not ready']);
  assert.equal(h.current(), 'A');
  h.failFlush(null);
  await h.press('카드 3, C');
  assert.equal(h.current(), 'C');
});

test('the next button adds a card after the last one', async (t) => {
  const h = await threeCardEditor(t);
  await h.press('카드 3, C');
  await h.press('다음 카드');
  assert.equal(h.current(), '');
  h.changeCard('D');
  assert.deepEqual(await h.savedTerms(), ['A', 'B', 'C', 'D']);
});

test('a card is added at the end, inserted after the current one, or copied', async (t) => {
  const h = await threeCardEditor(t);
  await h.press('카드 추가');
  h.changeCard('end');
  await h.press('카드 1, A');
  await h.manage('이 뒤에 빈 카드 삽입');
  h.changeCard('inserted');
  await h.press('카드 3, B');
  await h.manage('카드 복제');
  assert.equal(h.current(), 'B');
  h.changeCard('B copy');
  assert.deepEqual(await h.savedTerms(), ['A', 'inserted', 'B', 'B copy', 'C', 'end']);
});

test('deleting a card asks first and selects the one before it', async (t) => {
  const h = await threeCardEditor(t);
  await h.press('카드 2, B');
  await h.manage('카드 삭제');
  assert.equal(h.current(), 'B');
  await h.answer('삭제');
  assert.equal(h.current(), 'A');
  assert.deepEqual(await h.savedTerms(), ['A', 'C']);
});

test('reordering keeps the same card selected', async (t) => {
  const h = await threeCardEditor(t);
  await h.press('카드 2, B');
  await h.manage('카드 순서 변경');
  await h.reorder(([a, b, c]) => [c, a, b]);
  assert.equal(h.current(), 'B');
  assert.deepEqual(await h.savedTerms(), ['C', 'A', 'B']);
});

test('a set changed elsewhere is not overwritten unless asked', async (t) => {
  const h = await threeCardEditor(t);
  h.changeCard('mine');
  const [first] = h.store.getState().cards;
  await act(() => h.store.updateCard(first.id, item('theirs')));
  await h.press('세트 저장');
  assert.equal(h.store.getState().cards.find((card) => card.id === first.id).termRichText, '<p>theirs</p>');
  await h.press('변경 덮어쓰기');
  await h.answer('저장');
  assert.equal(h.store.getState().cards.find((card) => card.id === first.id).termRichText, '<p>mine</p>');
});

test('reloading a set changed elsewhere replaces the edits and allows saving again', async (t) => {
  const h = await threeCardEditor(t);
  h.changeCard('mine');
  const [first] = h.store.getState().cards;
  await act(() => h.store.updateCard(first.id, item('theirs')));
  await h.press('최신 원본 다시 불러오기');
  await h.answer('불러오기');
  assert.equal(h.current(), 'theirs');
  assert.deepEqual(await h.savedTerms(), ['theirs', 'B', 'C']);
});
