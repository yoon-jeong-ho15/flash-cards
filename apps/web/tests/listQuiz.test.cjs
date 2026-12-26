const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  buildListQuiz,
  buildListQuizSteps,
  canBuildListQuiz,
  isListAnswerCorrect,
  listAnswerCount,
  listItems,
  reconcileListQuiz,
  richTextLines,
  LIST_QUIZ_CHOICE_COUNT,
} = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));

const seeded = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
// Stand-in for the apps' HTML decoders: strip tags, decode the one entity the tests use.
const toText = (html) => html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&');

test('lines split on paragraphs, line breaks and list items; bullet lists read like typed dashes', () => {
  assert.deepEqual(richTextLines('<p>제목</p><p>- 경합성</p><p><strong>- 배제성</strong><br>- 가격 &amp; 시장</p>', toText), [
    '제목',
    '- 경합성',
    '- 배제성',
    '- 가격 & 시장',
  ]);
  assert.deepEqual(richTextLines('<ul><li><p>하나</p></li><li><p>둘</p></li></ul>', toText), ['- 하나', '- 둘']);
});

test('only dash or bullet lines are items; separators and repeats are dropped', () => {
  assert.deepEqual(listItems(['시장재의 특징', '- 경합성', '-배제성', '• 가격 기구', '---', '- 경합성.', '그 밖의 설명']), [
    '경합성',
    '배제성',
    '가격 기구',
  ]);
});

test('numbered lines are items like dashes', () => {
  assert.deepEqual(listItems(['특징', '1. 경합성', '2) 배제성', '3.14는 원주율']), ['경합성', '배제성']);
});
test('a back without marked lines lists each line', () => {
  assert.deepEqual(listItems(['경합성 있음', '배제성 있음', '경합성 있음.']), ['경합성 있음', '배제성 있음']);
  assert.deepEqual(listItems(['가장 가까운 역이 어디인가요?']), ['가장 가까운 역이 어디인가요?']);
  assert.deepEqual(listItems(['---']), []);
  assert.deepEqual(listItems([]), []);
});
test('a separator line does not make a back marked', () => {
  assert.deepEqual(listItems(['뜻', '---', '설명']), ['뜻', '설명']);
});
test('one-line backs make a list quiz possible', () => {
  const cards = ['a', 'b', 'c'].map((id) => ({ id, front: `${id}\u0000`, items: listItems([`뜻 ${id}`]) }));
  assert.equal(canBuildListQuiz(cards, (c) => c.items), true);
});

const card = (id, front, items) => ({ id, front: `${front}\u0000`, items });
const source = { items: (c) => c.items, frontKey: (c) => c.front };
const sets = [
  card('private', '시장재(사적재)', ['경합성 있음', '배제성 있음', '시장에서 거래', '가격 기구 작동']),
  card('public', '공공재', ['비경합성', '비배제성', '무임승차 문제', '정부가 공급']),
  card('club', '클럽재', ['비경합성 (혼잡 전까지)', '배제성 있음', '요금 부과']),
  card('commons', '공유자원', ['경합성 있음', '비배제성', '공유지의 비극', '남획 위험']),
  card('none', '외부효과', []),
];

test('every card with items is asked once, with all its items among about fifteen choices', () => {
  const big = [
    ...sets,
    ...Array.from({ length: 10 }, (_, i) => card(`x${i}`, `개념 ${i}`, [`설명 ${i}-1`, `설명 ${i}-2`])),
  ];
  const quiz = buildListQuiz(big, source, { random: seeded() });
  assert.deepEqual(quiz.map((q) => q.cardId).sort(), big.filter((c) => c.items.length).map((c) => c.id).sort());
  for (const q of quiz) {
    const own = big.find((c) => c.id === q.cardId).items;
    assert.equal(listAnswerCount(q), own.length);
    assert.deepEqual(q.choices.filter((c) => c.correct).map((c) => c.text).sort(), [...own].sort());
    assert.equal(q.choices.length, LIST_QUIZ_CHOICE_COUNT);
    assert.equal(new Set(q.choices.map((c) => c.text)).size, q.choices.length);
  }
});

test('an item another card shares with the answer is never offered as a wrong choice', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const q = buildListQuiz(sets, source, { random: seeded(seed) }).find((item) => item.cardId === 'private');
    const wrong = q.choices.filter((c) => !c.correct).map((c) => c.text);
    assert.ok(!wrong.includes('경합성 있음'));
    assert.ok(!wrong.includes('배제성 있음'));
  }
});

test('wrong items that read like the answers are preferred over unrelated ones', () => {
  const near = ['비경합성', '비배제성', '경합성 없음', '배제성 없음'];
  const set = [
    card('a', '시장재', ['경합성 있음', '배제성 있음']),
    card('b', '공공재', near),
    ...Array.from({ length: 12 }, (_, i) => card(`far${i}`, `역사 ${i}`, [`${1900 + i}년에 조약이 체결되었다`])),
  ];
  let close = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const q = buildListQuiz(set, source, { random: seeded(seed), choiceCount: 6 }).find((item) => item.cardId === 'a');
    close += q.choices.filter((c) => !c.correct && near.includes(c.text)).length;
  }
  // Four wrong choices per question, four similar items available: most picks should be the similar ones.
  assert.ok(close > 30 * 4 * 0.75, `close picks: ${close}`);
});

test('a back with many items still gets wrong choices to pick around', () => {
  const many = Array.from({ length: 14 }, (_, i) => `항목 ${i}`);
  const set = [card('a', '많음', many), ...Array.from({ length: 10 }, (_, i) => card(`b${i}`, `다른 ${i}`, [`보기 ${i}`]))];
  const q = buildListQuiz(set, source, { random: seeded(), onlyIds: ['a'] })[0];
  assert.equal(listAnswerCount(q), 14);
  assert.equal(q.choices.length - 14, 7);
});

test('the quiz needs enough items elsewhere to mix in', () => {
  const lonely = [card('a', '하나', ['가', '나']), card('b', '둘', ['가'])];
  assert.equal(canBuildListQuiz(lonely, (c) => c.items), false);
  assert.deepEqual(buildListQuiz(lonely, source, { random: seeded() }), []);
  assert.equal(canBuildListQuiz(sets, (c) => c.items), true);
  assert.equal(canBuildListQuiz([card('a', '빈 카드', [])], (c) => c.items), false);
});

test('grading needs exactly the answers; a retry asks only the given cards; deleted cards drop out', () => {
  const q = { cardId: 'a', choices: [{ text: '1', correct: true }, { text: '2', correct: false }, { text: '3', correct: true }] };
  assert.equal(isListAnswerCorrect(q, [0, 2]), true);
  assert.equal(isListAnswerCorrect(q, [2, 0]), true);
  assert.equal(isListAnswerCorrect(q, [0]), false);
  assert.equal(isListAnswerCorrect(q, [0, 1]), false);
  assert.equal(isListAnswerCorrect(q, [0, 1, 2]), false);
  const retry = buildListQuiz(sets, source, { random: seeded(3), onlyIds: ['public', 'club'] });
  assert.deepEqual(retry.map((item) => item.cardId).sort(), ['club', 'public']);
  assert.deepEqual(reconcileListQuiz(retry, new Set(['club'])).map((item) => item.cardId), ['club']);
});

test('building a list quiz in steps counts only cards with items and ends with the same quiz', () => {
  const steps = buildListQuizSteps(sets, source, { random: seeded(3) });
  const seen = [];
  let step;
  while (!(step = steps.next()).done) seen.push(step.value);
  assert.deepEqual(step.value, buildListQuiz(sets, source, { random: seeded(3) }));
  assert.deepEqual([...new Set(seen.map(({ made }) => made))], [0, 1, 2, 3, 4]);
  assert.deepEqual(seen.at(-1), { made: 4, total: 4 }, 'the card without items is not counted');
  assert.ok(seen.every(({ made, total }) => total === 4 || (total === 0 && made === 0)), 'the total is 0 until the items are read');
});
