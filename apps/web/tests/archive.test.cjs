const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { activeLibrary } = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));

const folders = [{ id: 'f1' }, { id: 'f2', archivedAt: 5 }];
const sets = [{ id: 's1', folderId: 'f1' }, { id: 's2', folderId: 'f2' }, { id: 's3', folderId: null }];
const cards = [{ id: 'c1', setId: 's1' }, { id: 'c2', setId: 's2' }, { id: 'c3', setId: 's3' }];

test('archived folders, their sets and their cards leave the active library', () => {
  const active = activeLibrary(folders, sets, cards);
  assert.deepEqual(active.folders.map((f) => f.id), ['f1']);
  assert.deepEqual(active.sets.map((s) => s.id), ['s1', 's3']);
  assert.deepEqual(active.cards.map((c) => c.id), ['c1', 'c3']);
});

test('nothing archived returns the same arrays', () => {
  const plain = [{ id: 'f1' }];
  const active = activeLibrary(plain, sets, cards);
  assert.equal(active.folders, plain);
  assert.equal(active.sets, sets);
  assert.equal(active.cards, cards);
});
