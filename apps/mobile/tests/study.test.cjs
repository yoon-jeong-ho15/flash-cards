const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers.cjs');
const { startSession, stepSession, reconcileSession, markAgain } = load('core/study.ts');
const { plainText, hasContent, sortSets } = load('core/content.ts');
const { shuffled } = load('../../../packages/types/src/index.ts');
const { quizFrontKey, cardListItems, availableQuizModes } = load('../../../packages/shared/src/index.ts');
const DAY = 86400000;
/** A memory last reviewed `ageDays` ago: remembered (30, 0), fading (10, 20), forgetting (2, 60). */
const aged = (stability, ageDays) => {
  const lastReview = Date.now() - ageDays * DAY;
  return { stability, difficulty: 5, due: lastReview + stability * DAY, lastReview, reps: 2, lapses: 0 };
};
const cards = [{ id: 'a', memory: aged(30, 0) }, { id: 'b', memory: aged(2, 60) }, { id: 'c' }];
test('study starts with every card by default, can limit to unfamiliar cards, and marks finish at the boundary', () => {
  let session = startSession(cards, false, true);
  assert.deepEqual(session.ids, ['b','c']); session = stepSession(session, -1); assert.equal(session.index, 0);
  session = stepSession(session, 1); assert.equal(session.index, 1); session = stepSession(session, 1); assert.equal(session.finished, true);
  assert.deepEqual(startSession(cards).ids, ['a','b','c']);
  assert.equal(startSession(cards, false, true, 2).round, 2);
  assert.deepEqual(startSession([], false, true).ids, []); assert.equal(startSession([]).finished, true);
});
test('deleting earlier cards preserves the currently displayed card; deleting the current last card clamps the index', () => {
  const initial = { ...startSession(cards, false, false), index: 2, flipped: true };
  const earlier = reconcileSession(initial, cards.slice(1)); assert.equal(earlier.ids[earlier.index], 'c'); assert.equal(earlier.flipped, true);
  const current = reconcileSession(initial, cards.slice(0, 2)); assert.equal(current.index, 1); assert.equal(current.flipped, false);
  assert.equal(reconcileSession(initial, []).finished, true);
});
test('progress changes do not remove cards mid-session or reset position', () => {
  const initial = { ...startSession(cards, false, true), index: 1 };
  const updated = reconcileSession(initial, cards.map(c => ({ ...c, memory: aged(30, 0) })));
  assert.deepEqual(updated.ids, ['b','c']); assert.equal(updated.index, 1); assert.equal(updated.finished, false);
});
test('visible-text search decodes numeric/entities, excludes scripts, attributes and HTML tags, and handles Korean', () => {
  assert.equal(plainText('<p>한글 &amp; &#x1F600;</p><img src="https://secret.example"><script>hidden</script>'), '한글 & 😀');
  assert.equal(hasContent({ termRichText: '<p>&nbsp;&#8203;　</p>', definitionRichText: '' }), false);
  assert.equal(hasContent({ termRichText: '<img src="https://example.com/image">', definitionRichText: '' }), true);
});
test('shuffle is non-mutating and complete; numeric Korean name sorting and date ties are stable', () => {
  const input = ['a','b','c']; const copy = shuffled(input, () => 0); assert.deepEqual(input, ['a','b','c']); assert.deepEqual([...copy].sort(), input);
  const sets = [{ title: '세트 10', createdAt: 1 }, { title: '세트 2', createdAt: 1 }];
  assert.deepEqual(sortSets(sets, 'name-asc').map(d => d.title), ['세트 2','세트 10']);
});
test('quiz choices compare visible fronts: markup and spacing differences read the same, images tell fronts apart', () => {
  assert.equal(quizFrontKey({ termRichText: '<p>Apple</p>' }), quizFrontKey({ termRichText: '<p><strong>apple </strong></p>' }));
  assert.notEqual(quizFrontKey({ termRichText: '', frontImageUrl: 'a' }), quizFrontKey({ termRichText: '', frontImageUrl: 'b' }));
  assert.notEqual(quizFrontKey({ termRichText: '<img src="a">' }), quizFrontKey({ termRichText: '<img src="b">' }));
});
test('list quiz items come from dash lines of the back, whether paragraphs, line breaks or bullet lists', () => {
  const back = (definitionRichText) => cardListItems({ definitionRichText });
  assert.deepEqual(back('<p>특징</p><p>- 경합성 &amp; 배제성</p><p><strong>- 가격</strong> 기구<br>-시장 거래</p>'), ['경합성 & 배제성', '가격 기구', '시장 거래']);
  assert.deepEqual(back('<ul><li><p>하나</p></li><li><p>둘</p></li></ul>'), ['하나', '둘']);
  assert.deepEqual(back('<p>설명만 있는 카드</p>'), ['설명만 있는 카드']);
  assert.deepEqual(back('<p></p>'), []);
});
test('available quiz modes: choices need two different fronts, lists need enough items from other cards', () => {
  const card = (id, front, back) => ({ id, termRichText: `<p>${front}</p>`, definitionRichText: back });
  assert.deepEqual(availableQuizModes([]), { choice: false, list: false });
  assert.deepEqual(availableQuizModes([card('a', '같음', '<p>- 하나</p>'), card('b', '같음', '<p>- 둘</p><p>- 셋</p>')]), { choice: false, list: true });
  assert.deepEqual(availableQuizModes([card('a', '앞', ''), card('b', '뒤', '')]), { choice: true, list: false });
});
test('notRememberedOnly keeps every card not at the remembered level, new cards included', () => {
  const mixed = [{ id: 'u' }, { id: 'fa', memory: aged(10, 20) }, { id: 'r', memory: aged(30, 0) }, { id: 'fo', memory: aged(2, 60) }, { id: 'r2', memory: aged(30, 3) }];
  assert.deepEqual(startSession(mixed, false, true).ids, ['u', 'fa', 'fo']);
  assert.deepEqual(startSession(mixed.filter(c => c.id.startsWith('r')), false, true).ids, ['r', 'r2'], 'falls back to all cards when none qualify');
});
test('markAgain records the card once and advances', () => {
  let session = startSession(cards);
  assert.deepEqual(session.again, []);
  session = markAgain(session, 'a');
  assert.deepEqual(session.again, ['a']); assert.equal(session.index, 1);
  session = markAgain({ ...session, index: 0 }, 'a');
  assert.deepEqual(session.again, ['a']);
  session = markAgain({ ...session, index: 2 }, 'c');
  assert.deepEqual(session.again, ['a', 'c']); assert.equal(session.finished, true);
});
test('startSession with onlyIds restarts just the again cards', () => {
  const session = startSession(cards, false, false, 2, ['c', 'a']);
  assert.deepEqual(session.ids, ['a', 'c']); assert.equal(session.round, 2); assert.deepEqual(session.again, []);
  assert.equal(startSession(cards, false, false, 2, []).finished, true);
});
