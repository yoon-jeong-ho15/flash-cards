const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { buildQuiz, canBuildQuiz, reconcileQuiz, frontSimilarity } = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));

const cards = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, front: id }));
const key = (card) => card.front;
// Deterministic but varied, so shuffles still move things around.
const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test('every card is asked once with four distinct choices that include the answer', () => {
  const quiz = buildQuiz(cards, key, { random: seeded() });
  assert.deepEqual(quiz.map((q) => q.cardId).sort(), cards.map((c) => c.id));
  for (const q of quiz) {
    assert.equal(q.choiceIds.length, 4);
    assert.ok(q.choiceIds.includes(q.cardId));
    assert.equal(new Set(q.choiceIds).size, 4);
  }
});

test('small sets get fewer choices, and fronts that read the same are never offered together', () => {
  const small = [{ id: 'a', front: 'x' }, { id: 'b', front: 'y' }, { id: 'c', front: 'x' }];
  const quiz = buildQuiz(small, key, { random: seeded() });
  assert.equal(quiz.length, 3);
  for (const q of quiz) {
    assert.equal(q.choiceIds.length, 2);
    assert.equal(new Set(q.choiceIds.map((id) => small.find((c) => c.id === id).front)).size, 2);
  }
  assert.equal(canBuildQuiz(small, key), true);
  assert.equal(canBuildQuiz([{ id: 'a', front: 'x' }, { id: 'b', front: 'x' }], key), false);
  assert.deepEqual(buildQuiz([{ id: 'a', front: 'x' }], key), []);
});

test('a retry asks only the given cards but still draws wrong choices from the whole set', () => {
  const quiz = buildQuiz(cards, key, { onlyIds: ['b', 'e'], random: seeded(3) });
  assert.deepEqual(quiz.map((q) => q.cardId).sort(), ['b', 'e']);
  assert.ok(quiz.every((q) => q.choiceIds.length === 4));
});

test('deleted cards drop out of questions and choices; a question left with one choice is dropped', () => {
  const quiz = [{ cardId: 'a', choiceIds: ['a', 'b', 'c'] }, { cardId: 'b', choiceIds: ['b', 'c'] }, { cardId: 'd', choiceIds: ['d', 'a'] }];
  assert.deepEqual(reconcileQuiz(quiz, new Set(['a', 'b', 'd'])), [
    { cardId: 'a', choiceIds: ['a', 'b'] },
    { cardId: 'd', choiceIds: ['d', 'a'] },
  ]);
});

// Keys in the app's format: visible text, NUL, front image URL.
const word = (id, text = id) => ({ id, front: `${text}\u0000` });
const choicesFor = (quiz, id) => quiz.find((q) => q.cardId === id).choiceIds.filter((c) => c !== id);

test('similarity weighs length and shared letters, for Korean too; empty text scores nothing', () => {
  assert.ok(frontSimilarity('apple', 'apply') > frontSimilarity('apple', 'whereisthestation'));
  assert.ok(frontSimilarity('사과', '사과나무') > frontSimilarity('사과', '바나나'));
  assert.equal(frontSimilarity('apple', 'apple'), 1);
  assert.equal(frontSimilarity('', 'apple'), 0);
});

test('wrong choices come from the fronts that read most like the answer, but vary between runs', () => {
  const similar = ['apply', 'apples', 'applet', 'maple', 'ample', 'appeal'];
  const far = ['where is the nearest station', 'could i see the menu please', 'thank you for your help', 'i would like to check in'];
  const set = [word('apple'), ...similar.map((w) => word(w)), ...far.map((w) => word(w))];
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const picked = choicesFor(buildQuiz(set, key, { random: seeded(seed) }), 'apple');
    assert.equal(picked.length, 3);
    for (const id of picked) assert.ok(similar.includes(id), `${id} should not beat the similar words`);
    picked.forEach((id) => seen.add(id));
  }
  assert.ok(seen.size > 3, 'the same question should not always get the same wrong choices');
});

test('with nothing alike in the set, fronts of similar length are preferred and the quiz still works', () => {
  const set = [word('cat'), word('dog'), word('sun'), word('pen'), word('a much longer sentence here'), word('another very long sentence'), word('and yet another long line'), word('the last long sentence of all')];
  let short = 0;
  let long = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const picked = choicesFor(buildQuiz(set, key, { random: seeded(seed) }), 'cat');
    assert.equal(picked.length, 3);
    for (const id of picked) ['dog', 'sun', 'pen'].includes(id) ? short++ : long++;
  }
  // Three short words against four long sentences: the short ones should win most of the picks.
  assert.ok(short > long * 2, `short ${short} vs long ${long}`);
});

test('near-duplicates of the answer ("check in" / "check-in") are a last resort, and image-only fronts still get choices', () => {
  const set = [word('a', 'check in'), word('b', 'check-in'), word('c', 'check out'), word('d', 'checking'), word('e', 'chicken')];
  for (let seed = 1; seed <= 20; seed++) assert.ok(!choicesFor(buildQuiz(set, key, { random: seeded(seed) }), 'a').includes('b'));
  const tight = [word('a', 'check in'), word('b', 'check-in'), word('c', 'check out')];
  assert.deepEqual(choicesFor(buildQuiz(tight, key, { random: seeded(2) }), 'a').sort(), ['b', 'c']);
  const images = [{ id: 'x', front: '\u0000img-x' }, { id: 'y', front: '\u0000img-y' }, word('z', 'zebra')];
  assert.equal(choicesFor(buildQuiz(images, key, { random: seeded(5) }), 'x').length, 2);
});
