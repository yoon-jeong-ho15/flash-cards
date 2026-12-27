const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { activeLibrary, folderProgress, todayGroups } = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));

const now = new Date(2026, 11, 27, 12).getTime();
const folder = (id, title, extra) => ({ id, title, createdAt: 1, ...extra });
const set = (id, folderId) => ({ id, folderId, title: id, createdAt: 1, updatedAt: 1 });
const card = (id, setId, extra) => ({ id, setId, termRichText: id, definitionRichText: id, ...extra });
const memory = { stability: 5, difficulty: 5, due: now, lastReview: now, reps: 1, lapses: 0 };

test('each folder with cards gets its recall and the share of cards seen', () => {
  const library = activeLibrary(
    [folder('f1', '행정학'), folder('f2', '행정법'), folder('f3', '빈 폴더'), folder('f4', '보관', { archivedAt: 1 })],
    [set('s1', 'f1'), set('s2', 'f2'), set('s4', 'f4'), set('s5', null)],
    [card('a', 's1', { memory }), card('b', 's1'), card('c', 's1'), card('d', 's1'), card('e', 's2'), card('f', 's2'),
      card('g', 's4', { memory }), card('h', 's5')],
  );
  const rows = folderProgress(todayGroups(library.folders, library.sets, library.cards), now);
  assert.deepEqual(rows, [
    { key: 'f1', folderId: 'f1', title: '행정학', seenPercent: 25, recall: '기억 확률 100%', seen: '본 카드 1 / 4' },
    { key: 'f2', folderId: 'f2', title: '행정법', seenPercent: 0, seen: '아직 시작하지 않았어요 · 2장' },
    { key: 'none', title: '폴더 없음', seenPercent: 0, seen: '아직 시작하지 않았어요 · 1장' },
  ]);
  assert.deepEqual(folderProgress([], now), []);
});
