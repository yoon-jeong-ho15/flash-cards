const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { buildQuiz, buildQuizSteps, canBuildQuiz, reconcileQuiz, frontSimilarity } = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));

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

// ---- cards that would also be right ----
const backed = (id, ...back) => ({ id, front: `${id}\u0000`, back });
const backLines = (card) => card.back;
const choicesOver = (pool, id, runs = 40) => {
  const seen = new Set();
  for (let seed = 1; seed <= runs; seed++)
    for (const c of choicesFor(buildQuiz(pool, key, { backLines, onlyIds: [id], random: seeded(seed) }), id)) seen.add(c);
  return seen;
};
const others = [backed('fix d', 'four'), backed('fix e', 'five'), backed('fix f', 'six'), backed('fix g', 'seven')];

test('a card whose back says the same is never a wrong choice, whatever its spacing and marks', () => {
  const pool = [backed('fix a', '- 해결 : 강제배분법'), backed('fix b', '해결: 강제 배분법'), ...others];
  assert.ok(choicesOver(pool.map(({ back, ...card }) => ({ ...card, back: [] })), 'fix a').has('fix b'));
  assert.equal(choicesOver(pool, 'fix a').has('fix b'), false);
  assert.equal(choicesOver(pool, 'fix b').has('fix a'), false);
  assert.ok(buildQuiz(pool, key, { backLines, random: seeded() }).every((q) => q.choiceIds.length === 4));
});

test('a back that holds every line shown is left out; one that lacks a line is still offered', () => {
  const pool = [backed('fix a', '의결 필요'), backed('fix b', '채무를 지는 행위', '의결 필요'), ...others];
  assert.equal(choicesOver(pool, 'fix a').has('fix b'), false);
  assert.ok(choicesOver(pool, 'fix b').has('fix a'));
});

test('a front is left out when any of its cards would be right', () => {
  const twin = { ...backed('fix b', 'one'), id: 'twin' };
  const pool = [backed('fix a', 'one'), backed('fix b', 'other'), twin, ...others];
  const seen = choicesOver(pool, 'fix a');
  assert.equal(seen.has('fix b') || seen.has('twin'), false);
});

test('left-out cards do not fill up a small set, but a question that would have no choice keeps them', () => {
  const small = [backed('fix a', 'one'), backed('fix b', 'one'), backed('fix c', 'two')];
  assert.deepEqual([...choicesOver(small, 'fix a')], ['fix c']);
  assert.deepEqual([...choicesOver(small.slice(0, 2), 'fix a')], ['fix b']);
});

test('a back without text rules nothing out', () => {
  const pool = [backed('fix a'), backed('fix b'), backed('fix c', '---'), backed('fix d', 'x')];
  assert.equal(choicesOver(pool, 'fix a').size, 3);
  assert.equal(choicesOver(pool, 'fix c').size, 3);
});

test('the choice quiz of the apps compares the backs of the cards', () => {
  const harness = require('./support.cjs').createHarness();
  const { choiceQuiz } = harness.load(path.resolve(harness.root, '../../../packages/shared/src/quizKinds.ts'));
  const card = (id, front, back) => ({ id, setId: 's', termRichText: `<p>${front}</p>`, definitionRichText: back });
  const pool = [card('a', '집중화의 해결', '<p>- 강제배분법</p>'), card('b', '관대화의 해결', '<p>-  강제 배분법</p><p></p>'),
    card('c', '시간적 오류의 해결', '<p>- 중요사건기록법</p>'), card('d', '연쇄효과의 해결', '<p>- 강제선택법</p>')];
  for (let i = 0; i < 20; i++) assert.deepEqual([...choiceQuiz.build(pool, ['a'])[0].choiceIds].sort(), ['a', 'c', 'd']);
});

test('building in steps reports growing progress and ends with the same quiz', () => {
  const backLines = (card) => [`${card.front} back`];
  const options = () => ({ backLines, onlyIds: ['b', 'e', 'f'], random: seeded(3) });
  const steps = buildQuizSteps(cards, key, options());
  const made = [];
  let step;
  while (!(step = steps.next()).done) {
    assert.equal(step.value.total, 3);
    made.push(step.value.made);
  }
  assert.deepEqual(step.value, buildQuiz(cards, key, options()));
  assert.deepEqual([...new Set(made)], [0, 1, 2, 3], 'progress never goes back and reaches the total');
  assert.ok(made.filter((count) => count === 0).length > 1, 'reading the cards can be paused too');
});
