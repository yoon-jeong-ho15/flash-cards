const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHarness } = require('./support.cjs');
const { hookRenderer } = require('./hookRenderer.cjs');

const plain = (value) => JSON.parse(JSON.stringify(value));
const cards = (...ids) => ids.map((id) => ({ id }));

/** A quiz that asks the cards in order; the right answer is 'right'. */
const kind = {
  build: (pool, onlyIds) => pool.filter((c) => !onlyIds || onlyIds.includes(c.id)).map((c) => ({ cardId: c.id })),
  reconcile: (questions, ids) => questions.filter((q) => ids.has(q.cardId)),
  isCorrect: (question, answer) => answer === 'right',
  toReview: (question, answer) => ({ kind: 'choice', correct: answer === 'right' }),
};

function mount(initial) {
  const renderer = hookRenderer();
  const reviews = [];
  const state = { recordReview: async (id, answer) => { reviews.push([id, answer.correct]); } };
  const src = path.resolve(__dirname, '../src');
  const { load } = createHarness({}, new Map(), {
    react: renderer.react,
    [path.join(src, 'store/useFlashcardStore.ts')]: { useFlashcardStore: (select) => select(state) },
  });
  const { useQuizSession } = load(path.join(src, 'hooks/useQuizSession.ts'));
  const props = { onlyIds: undefined, ...initial };
  return { reviews, props, view: () => renderer.render(() => useQuizSession(kind, props)), cleanup: renderer.cleanup };
}

const play = (quiz, ...answers) => {
  for (const answer of answers) {
    quiz.view().submit(answer);
    quiz.view().next();
  }
  return quiz.view();
};

test('a quiz session retries wrong answers as the next round, restarts at round 1 and scores first answers only', () => {
  let finishes = 0;
  const quiz = mount({ cards: cards('a', 'b', 'c'), onFinished: () => finishes++ });
  try {
    let view = play(quiz, 'right', 'wrong', 'right');
    assert.equal(view.finished, true);
    assert.equal(view.outcome.correctCount, 2);
    assert.deepEqual(plain(view.outcome.wrong), [{ cardId: 'b', question: { cardId: 'b' } }]);

    view.retryWrong();
    view = quiz.view();
    assert.deepEqual([view.round, view.questions.length, view.question.cardId, view.answer], [2, 1, 'b', undefined]);
    view = play(quiz, 'right');
    assert.equal(view.outcome.wrong.length, 0);

    view.restartAll();
    view = quiz.view();
    assert.deepEqual([view.round, view.questions.length], [1, 3]);
    play(quiz, 'wrong', 'wrong', 'wrong');
    assert.deepEqual(quiz.reviews, [['a', true], ['b', false], ['c', true]]);
    assert.equal(finishes, 1);
  } finally { quiz.cleanup(); }
});

test('a question is answered once and cannot be skipped', () => {
  const quiz = mount({ cards: cards('a', 'b') });
  try {
    quiz.view().next();
    assert.equal(quiz.view().index, 0, 'unanswered questions stay');
    quiz.view().submit('wrong');
    quiz.view().submit('right');
    assert.equal(quiz.view().answer, 'wrong');
    assert.equal(quiz.reviews.length, 1);
  } finally { quiz.cleanup(); }
});

test('restarting a bundle asks only the bundle, and deleted cards drop out of the questions and the score', () => {
  const quiz = mount({ cards: cards('a', 'b', 'c'), onlyIds: ['a', 'b'] });
  try {
    let view = play(quiz, 'wrong', 'right');
    view.restartAll();
    assert.deepEqual(plain(quiz.view().questions), [{ cardId: 'a' }, { cardId: 'b' }]);
    play(quiz, 'wrong', 'right');
    quiz.props.cards = cards('b', 'c');
    view = quiz.view();
    assert.deepEqual([view.questions.length, view.outcome.correctCount, view.outcome.wrong.length], [1, 1, 0]);
  } finally { quiz.cleanup(); }
});

test('going back shows the earlier question with its answer, and changes neither the answer nor the score', () => {
  const quiz = mount({ cards: cards('a', 'b') });
  try {
    quiz.view().previous();
    assert.equal(quiz.view().index, 0, 'there is nothing before the first question');
    play(quiz, 'wrong');
    quiz.view().previous();
    let view = quiz.view();
    assert.deepEqual([view.question.cardId, view.answer], ['a', 'wrong']);
    view.submit('right');
    assert.equal(quiz.view().answer, 'wrong');
    quiz.view().next();
    view = quiz.view();
    assert.deepEqual([view.question.cardId, view.answer], ['b', undefined]);
    assert.deepEqual(quiz.reviews, [['a', false]]);
  } finally { quiz.cleanup(); }
});

test('the result goes back to the last question, also after a card was deleted', () => {
  let finishes = 0;
  const quiz = mount({ cards: cards('a', 'b', 'c'), onFinished: () => finishes++ });
  try {
    play(quiz, 'right', 'right', 'right');
    quiz.props.cards = cards('a', 'b');
    quiz.view().previous();
    assert.equal(quiz.view().question.cardId, 'b');
    quiz.view().next();
    assert.equal(quiz.view().finished, true);
    assert.equal(finishes, 1);
  } finally { quiz.cleanup(); }
});

const earlier = (answers) => ({ right: [], wrong: [], unknown: [], ...answers });

test('a resumed bundle counts on from the cards answered before, until a new round starts', () => {
  const quiz = mount({ cards: cards('a', 'b', 'c'), onlyIds: ['b', 'c'], answeredEarlier: earlier({ right: ['a'] }) });
  const place = () => { const { header, index } = quiz.view(); return [header.position, header.total, index]; };
  try {
    assert.deepEqual(place(), [2, 3, 0]);
    play(quiz, 'wrong');
    assert.deepEqual(place(), [3, 3, 1]);
    quiz.view().previous();
    assert.deepEqual(place(), [2, 3, 0]);
    quiz.view().next();
    play(quiz, 'right');
    quiz.view().retryWrong();
    assert.deepEqual(place(), [1, 1, 0]);
    quiz.view().restartAll();
    assert.deepEqual(place(), [1, 3, 0], 'everything means the whole bundle');
  } finally { quiz.cleanup(); }
});

test('the result of a resumed bundle takes in the earlier answers, and the retry asks their wrong ones too', () => {
  const quiz = mount({
    cards: cards('a', 'b', 'c', 'd', 'e'), onlyIds: ['d', 'e'], answeredEarlier: earlier({ right: ['a'], wrong: ['b', 'c'] }),
  });
  const counts = () => { const { total, correctCount, wrong } = quiz.view().outcome; return [total, correctCount, wrong.length]; };
  try {
    play(quiz, 'right', 'wrong');
    assert.deepEqual(counts(), [5, 2, 3]);
    assert.deepEqual(plain(quiz.view().outcome.wrong), [{ cardId: 'b' }, { cardId: 'c' }, { cardId: 'e', question: { cardId: 'e' } }]);
    quiz.props.cards = cards('a', 'c', 'd', 'e');
    assert.deepEqual(counts(), [4, 2, 2], 'a deleted card drops out');
    quiz.view().retryWrong();
    assert.deepEqual(plain(quiz.view().questions), [{ cardId: 'c' }, { cardId: 'e' }]);
    play(quiz, 'right', 'right');
    assert.deepEqual(counts(), [2, 2, 0]);
    assert.deepEqual(quiz.reviews, [['d', true], ['e', false], ['c', true]]);
  } finally { quiz.cleanup(); }
});

test('the header adds up the earlier right answers only when all of them are known', () => {
  const score = (answeredEarlier) => {
    const quiz = mount({ cards: cards('a', 'b', 'c', 'd'), onlyIds: ['c', 'd'], answeredEarlier });
    try {
      const { header, outcome } = play(quiz, 'right');
      return [header.correctCount, header.isCorrectThisVisitOnly, outcome.total, outcome.unknownCount];
    } finally { quiz.cleanup(); }
  };
  assert.deepEqual(score(earlier({ right: ['a'], wrong: ['b'] })), [2, false, 3, 0]);
  assert.deepEqual(score(earlier({ right: ['a'], unknown: ['b'] })), [1, true, 2, 1]);
  assert.deepEqual(score(undefined), [1, false, 1, 0]);
});
