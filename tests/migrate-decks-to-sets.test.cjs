const test = require('node:test');
const assert = require('node:assert/strict');
const { migrate } = require('../scripts/migrate-decks-to-sets.cjs');

/** Minimal in-memory stand-in for the firebase-admin Firestore calls the migration uses. */
function fakeDb(initial) {
  const data = new Map(Object.entries(initial).map(([name, docs]) => [name, new Map(Object.entries(docs))]));
  const collection = name => {
    if (!data.has(name)) data.set(name, new Map());
    const docs = data.get(name);
    const ref = id => ({ collection: name, id });
    return {
      doc: ref,
      get: async () => ({ docs: [...docs].map(([id, value]) => ({ id, ref: ref(id), data: () => structuredClone(value) })) }),
    };
  };
  let commits = 0;
  const db = {
    collection,
    batch: () => {
      const ops = [];
      return {
        set: (ref, value) => ops.push(() => data.get(ref.collection).set(ref.id, structuredClone(value))),
        update: (ref, patch) => ops.push(() => {
          const docs = data.get(ref.collection);
          if (!docs.has(ref.id)) throw new Error(`missing ${ref.id}`);
          docs.set(ref.id, { ...docs.get(ref.id), ...patch });
        }),
        commit: async () => { ops.forEach(op => op()); commits++; },
      };
    },
  };
  return { db, data, commits: () => commits };
}
const quiet = () => {};
const seed = () => ({
  flashcard_decks: {
    'deck-a': { userId: 'u1', title: 'A', folderId: null, createdAt: 1, updatedAt: 2 },
    'deck-b': { userId: 'u1', title: 'B', folderId: 'f1', createdAt: 1, updatedAt: 2 },
    'deck-c': { userId: 'u2', title: 'C old', folderId: null, createdAt: 1, updatedAt: 2 },
  },
  flashcard_sets: {
    'deck-c': { userId: 'u2', title: 'C edited after rename', folderId: null, createdAt: 1, updatedAt: 9 },
    'set-new': { userId: 'u1', title: 'new', folderId: null, createdAt: 5, updatedAt: 5 },
  },
  flashcard_cards: {
    c1: { userId: 'u1', deckId: 'deck-a', termRichText: '<p>q</p>', contentVersion: 'v1' },
    c2: { userId: 'u1', deckId: 'deck-b' },
    c3: { userId: 'u1', setId: 'set-new' },
    c4: { userId: 'u1' },
  },
});

test('dry run reports the plan and writes nothing', async () => {
  const { db, data, commits } = fakeDb(seed());
  const before = JSON.stringify([...data].map(([name, docs]) => [name, [...docs]]));
  const report = await migrate(db, { log: quiet });
  assert.equal(report.setsToCopy, 2);
  assert.deepEqual(report.setConflicts, ['deck-c']);
  assert.equal(report.cardsToUpdate, 2);
  assert.equal(report.cardsAlreadyMigrated, 1);
  assert.deepEqual(report.cardsWithoutSet, ['c4']);
  assert.equal(commits(), 0);
  assert.equal(JSON.stringify([...data].map(([name, docs]) => [name, [...docs]])), before);
});

test('apply copies legacy sets, fills card setId, and keeps legacy data and newer sets intact', async () => {
  const { db, data } = fakeDb(seed());
  await migrate(db, { apply: true, log: quiet });
  const sets = data.get('flashcard_sets');
  assert.deepEqual(sets.get('deck-a'), seed().flashcard_decks['deck-a']);
  assert.deepEqual(sets.get('deck-b'), seed().flashcard_decks['deck-b']);
  assert.equal(sets.get('deck-c').title, 'C edited after rename');
  assert.equal(sets.size, 4);
  const cards = data.get('flashcard_cards');
  assert.deepEqual(cards.get('c1'), { ...seed().flashcard_cards.c1, setId: 'deck-a' });
  assert.equal(cards.get('c2').setId, 'deck-b');
  assert.equal(cards.get('c3').setId, 'set-new');
  assert.equal('setId' in cards.get('c4'), false);
  assert.equal(data.get('flashcard_decks').size, 3);
});

test('a second run finds nothing left to do', async () => {
  const { db, commits } = fakeDb(seed());
  await migrate(db, { apply: true, log: quiet });
  const after = commits();
  const report = await migrate(db, { apply: true, log: quiet });
  assert.equal(report.setsToCopy, 0); assert.equal(report.setsAlreadyCopied, 2);
  assert.equal(report.cardsToUpdate, 0); assert.equal(report.cardsAlreadyMigrated, 3);
  assert.equal(commits(), after);
});

test('writes are split into batches below the Firestore limit', async () => {
  const cards = Object.fromEntries(Array.from({ length: 900 }, (_, i) => [`c${i}`, { userId: 'u', deckId: 'deck-a' }]));
  const { db, data, commits } = fakeDb({ flashcard_decks: { 'deck-a': { userId: 'u', title: 'A' } }, flashcard_cards: cards });
  await migrate(db, { apply: true, log: quiet });
  assert.equal(commits(), 3);
  assert.ok([...data.get('flashcard_cards').values()].every(card => card.setId === 'deck-a'));
});
