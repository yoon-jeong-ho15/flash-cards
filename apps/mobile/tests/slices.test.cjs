const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers.cjs');
const { runFor } = load('core/slices.ts');

function* countTo(total) {
  for (let i = 1; i <= total; i++) yield i;
  return 'done';
}
/** A clock that moves 10ms each time it is read. */
const ticking = () => { let now = 0; return () => (now += 10); };

test('work stops when its time is up and carries on from there', () => {
  const steps = countTo(5);
  assert.deepEqual(runFor(steps, 30, ticking()), { done: false, value: 3 });
  assert.deepEqual(runFor(steps, 30, ticking()), { done: true, value: 'done' });
});

test('work that fits in its time finishes in one go', () => {
  assert.deepEqual(runFor(countTo(5), 1000, ticking()), { done: true, value: 'done' });
});

test('every call moves on by at least one step', () => {
  const steps = countTo(2);
  assert.deepEqual(runFor(steps, 0, ticking()), { done: false, value: 1 });
  assert.deepEqual(runFor(steps, 0, ticking()), { done: false, value: 2 });
  assert.deepEqual(runFor(steps, 0, ticking()), { done: true, value: 'done' });
});

test('making a quiz never lowercases by locale, which takes milliseconds per call on Android', t => {
  const { choiceQuiz, listQuiz } = load('../../../packages/shared/src/quizKinds.ts');
  const cards = ['One', 'Two', 'Three'].map(id => ({ id, termRichText: `<p>${id}</p>`, definitionRichText: `<p>- ${id}A</p><p>- ${id}B</p>` }));
  const slow = t.mock.method(String.prototype, 'toLocaleLowerCase');
  assert.equal(choiceQuiz.build(cards).length, 3);
  assert.equal(listQuiz.build(cards).length, 3);
  assert.equal(slow.mock.callCount(), 0);
});

test('searching ignores case without lowercasing by locale', t => {
  const { cardMatches, titleMatches } = load('../../../packages/shared/src/search.ts');
  const card = { termRichText: '<p>GDP 디플레이터</p>', definitionRichText: '<p>Price Index</p>' };
  const slow = t.mock.method(String.prototype, 'toLocaleLowerCase');
  assert.ok(cardMatches(card, ' gdp 디플') && cardMatches(card, 'price INDEX'));
  assert.ok(!cardMatches(card, 'cpi'));
  assert.ok(titleMatches({ title: 'JavaScript 기초' }, 'javascript'));
  assert.equal(slow.mock.callCount(), 0);
});
