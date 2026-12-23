const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHarness } = require('./support.cjs');
const { hookRenderer } = require('./hookRenderer.cjs');

/** Presses keys on a quiz screen in the given state and reports what each key did. */
function quizKeys(state, dialogOpen = false) {
  const renderer = hookRenderer();
  const h = createHarness({}, new Map(), { react: renderer.react });
  let keydown;
  h.window.addEventListener = (type, listener) => { if (type === 'keydown') keydown = listener; };
  h.context.document = { querySelector: () => (dialogOpen ? {} : null) };
  const { useQuizKeys } = h.load(path.join(h.root, 'hooks/useQuizKeys.ts'));
  const calls = [];
  const log = (name) => (...args) => calls.push([name, ...args].join(' '));
  renderer.render(() => useQuizKeys({
    asking: true, answered: false,
    onExit: log('exit'), onPrevious: log('previous'), onNext: log('next'), onDontKnow: log('dontKnow'), ...state(log),
  }));
  return (key, on, extra) => {
    calls.length = 0;
    let handled = false;
    keydown({ key, target: { closest: (selector) => (selector === on ? {} : null) }, preventDefault: () => { handled = true; }, ...extra });
    return calls.length ? calls.join() : handled ? 'blocked' : 'native';
  };
}
const choice = (extra) => (log) => ({ choiceCount: 4, onChoose: log('choose'), ...extra });
const list = (extra) => (log) => ({ onSubmit: log('submit'), ...extra });
const PREVIOUS = '[data-previous-question]';
const DONT_KNOW = '[data-dont-know]';

test('number keys pick one of the choices on screen', () => {
  const press = quizKeys(choice());
  assert.deepEqual(['1', '4', '5', '0'].map((key) => press(key)), ['choose 0', 'choose 3', 'native', 'dontKnow']);
  assert.equal(quizKeys(list())('1'), 'native', 'a list quiz has no numbered choices');
});

test('Enter and the right arrow move on only once the question is answered', () => {
  const before = quizKeys(choice());
  assert.deepEqual([before('Enter'), before('ArrowRight')], ['native', 'native']);
  const after = quizKeys(choice({ answered: true }));
  assert.deepEqual([after('Enter'), after('ArrowRight'), after('Enter', DONT_KNOW)], ['next', 'next', 'next']);
});

test('Enter submits the picks of a list quiz, but the right arrow does not', () => {
  const press = quizKeys(list());
  assert.deepEqual([press('Enter'), press('ArrowRight')], ['submit', 'native']);
  assert.equal(quizKeys(list({ answered: true }))('Enter'), 'next');
});

test('Enter on a focused previous or give-up button presses that button', () => {
  const press = quizKeys(list());
  assert.deepEqual([press('Enter', PREVIOUS), press('Enter', DONT_KNOW)], ['native', 'native']);
  assert.equal(quizKeys(choice({ answered: true }))('Enter', PREVIOUS), 'native');
});

test('the left arrow goes back and Escape leaves', () => {
  const press = quizKeys(list());
  assert.deepEqual([press('ArrowLeft'), press('Escape')], ['previous', 'exit']);
});

test('off the questions, such as on the result, only Escape is a shortcut', () => {
  for (const kind of [choice, list]) {
    const press = quizKeys(kind({ asking: false }));
    assert.deepEqual(['Enter', '0', '1', 'ArrowLeft', 'Escape'].map((key) => press(key)), ['native', 'native', 'native', 'native', 'exit']);
  }
});

test('keys meant for a dialog, an IME, the browser or another handler are left alone', () => {
  assert.equal(quizKeys(list(), true)('Escape'), 'native');
  const press = quizKeys(list());
  for (const extra of ['isComposing', 'metaKey', 'ctrlKey', 'altKey', 'defaultPrevented']) assert.equal(press('Enter', undefined, { [extra]: true }), 'native', extra);
});
