const test = require('node:test');
const assert = require('node:assert/strict');
const { load, emptySnapshot } = require('./helpers.cjs');
const { applyWriteResults, enqueueChanges, markCreationsAttempted, omitDeferredDeletes } = load('core/syncQueue.ts');

const MEMORY = { stability: 3, difficulty: 5, due: 2, lastReview: 1, reps: 1, lapses: 0 };
const card = (extra) => ({ id: 'c1', setId: 's1', termRichText: 'front', definitionRichText: 'back', ...extra });
const snapshot = (cards, outbox = {}, revision = 1) => ({ ...emptySnapshot(), cards, outbox, revision });
const upsert = (extra) => ({ kind: 'cards', id: 'c1', revision: 1, contentRevision: 1, deleted: false, writeState: 'existing', ...extra });
const removal = (extra) => ({ kind: 'cards', id: 'c1', revision: 1, deleted: true, writeState: 'existing', ...extra });
const edit = (before, after, cardChange) => enqueueChanges(before, { ...before, cards: after }, before.revision + 1, cardChange)['cards:c1'];
/** Applies one answer to card c1, sent as `sent` and by now queued as `latest`. */
const answer = (result, sent, latest = sent, options = {}) =>
  applyWriteResults(latest, sent, [{ key: 'cards:c1', ...result }], { firstSends: new Set(), newCardId: () => 'copy', ...options });

test('a new document is queued as unsent and an edited one as existing', () => {
  assert.deepEqual(edit(snapshot([]), [card()]), upsert({ revision: 2, contentRevision: 2, writeState: 'unsent' }));
  assert.deepEqual(edit(snapshot([card()]), [card({ termRichText: 'new' })]), upsert({ revision: 2, contentRevision: 2 }));
});

test('a score change is queued as progress only, but joins a queued content edit', () => {
  const rated = [card({ memory: MEMORY })];
  const alone = edit(snapshot([card()]), rated, 'progress');
  assert.deepEqual([alone.learnedOnly, alone.progressChanged, alone.contentRevision], [true, true, undefined]);
  const joined = edit(snapshot([card()], { 'cards:c1': upsert() }), rated, 'progress');
  assert.deepEqual([joined.learnedOnly, joined.progressChanged, joined.contentRevision], [undefined, true, 1]);
});

test('deleting a document that was never sent only drops it from the queue', () => {
  const removed = (writeState) => edit(snapshot([card()], { 'cards:c1': upsert({ writeState }) }), []);
  assert.equal(removed('unsent'), undefined);
  assert.deepEqual(removed('attempted'), removal({ revision: 2, writeState: 'attempted' }));
  assert.deepEqual(removed('existing'), removal({ revision: 2 }));
});

test('queueing leaves the earlier queue untouched and skips unchanged documents', () => {
  const before = snapshot([card()], { 'cards:c1': upsert() });
  const copy = structuredClone(before);
  edit(before, [card({ termRichText: 'new' })]);
  assert.deepEqual(before, copy);
  assert.deepEqual(enqueueChanges(snapshot([card()]), snapshot([card()]), 2), {});
});

test('only creations are marked as attempted', () => {
  const marked = markCreationsAttempted({ a: upsert({ writeState: 'unsent' }), b: upsert(), c: upsert({ writeState: undefined }) });
  assert.deepEqual(Object.values(marked).map((item) => item.writeState), ['attempted', 'existing', undefined]);
});

test('a deferred delete is left out until it is queued again', () => {
  const outbox = { 'cards:c1': removal(), 'cards:c2': removal({ id: 'c2' }) };
  assert.deepEqual(Object.keys(omitDeferredDeletes(outbox, new Map([['cards:c1', 1]]))), ['cards:c2']);
  assert.deepEqual(Object.keys(omitDeferredDeletes(outbox, new Map([['cards:c1', 0]]))), ['cards:c1', 'cards:c2']);
});

test('a written card leaves the queue with its new version', () => {
  const { cards, outbox } = answer({ outcome: 'written', contentVersion: 'v2' }, snapshot([card()], { 'cards:c1': upsert() }));
  assert.deepEqual([cards[0].contentVersion, outbox], ['v2', {}]);
});

test('an edit made during the write stays queued on the new version', () => {
  const sent = snapshot([card()], { 'cards:c1': upsert({ writeState: 'attempted' }) });
  const latest = snapshot([card({ termRichText: 'newer' })], { 'cards:c1': upsert({ writeState: 'attempted', revision: 2, contentRevision: 2 }) }, 2);
  const { cards, outbox } = answer({ outcome: 'written', contentVersion: 'v2' }, sent, latest);
  assert.deepEqual([cards[0].termRichText, cards[0].contentVersion], ['newer', 'v2']);
  assert.deepEqual(outbox['cards:c1'], upsert({ revision: 2, contentRevision: 2 }));
});

test('a score recorded during a content write is then sent as progress only', () => {
  const sent = snapshot([card()], { 'cards:c1': upsert() });
  const latest = snapshot([card({ memory: MEMORY })], { 'cards:c1': upsert({ revision: 2, progressChanged: true }) }, 2);
  assert.deepEqual(answer({ outcome: 'written', contentVersion: 'v2' }, sent, latest).outbox['cards:c1'],
    { kind: 'cards', id: 'c1', revision: 2, deleted: false, writeState: 'existing', learnedOnly: true, progressChanged: true });
});

test('a conflict takes the server card and keeps the local edit aside', () => {
  const mine = card({ termRichText: 'mine' });
  const serverCard = card({ termRichText: 'theirs', contentVersion: 'v9' });
  const result = answer({ outcome: 'conflict', serverCard }, snapshot([mine], { 'cards:c1': upsert() }));
  assert.deepEqual([result.cards, result.cardConflicts, result.outbox], [[serverCard], { c1: mine }, {}]);
});

test('a card deleted elsewhere goes away, unless it was edited since', () => {
  const sent = snapshot([card({ memory: MEMORY })], { 'cards:c1': upsert() });
  const gone = answer({ outcome: 'missing' }, sent);
  assert.deepEqual([gone.cards, gone.outbox], [[], {}]);
  const latest = { ...sent, revision: 2, outbox: { 'cards:c1': upsert({ revision: 2, contentRevision: 2 }) } };
  const kept = answer({ outcome: 'missing' }, sent, latest);
  assert.deepEqual(kept.cards.map((item) => item.id), ['copy']);
  assert.deepEqual(kept.outbox, { 'cards:copy': upsert({ id: 'copy', revision: 2, contentRevision: 2, writeState: 'unsent', progressChanged: true }) });
});

test('a creation that was not sent becomes unsent again, and goes away if deleted meanwhile', () => {
  const sent = snapshot([card()], { 'cards:c1': upsert({ writeState: 'attempted' }) });
  const firstSends = new Set(['cards:c1']);
  assert.equal(answer({ outcome: 'not-sent' }, sent, sent, { firstSends }).outbox['cards:c1'].writeState, 'unsent');
  assert.equal(answer({ outcome: 'not-sent' }, sent).outbox['cards:c1'].writeState, 'attempted', 'an earlier attempt may have created it');
  const latest = snapshot([], { 'cards:c1': removal({ writeState: 'attempted' }) });
  assert.deepEqual(answer({ outcome: 'not-sent' }, sent, latest, { firstSends }).outbox, {});
});

test('a missing delete is deferred only while its creation may still arrive', () => {
  const result = (writeState) => answer({ outcome: 'missing' }, snapshot([], { 'cards:c1': removal({ writeState }) }));
  assert.deepEqual([result('attempted').deferredDeletes, Object.keys(result('attempted').outbox)], [[['cards:c1', 1]], ['cards:c1']]);
  assert.deepEqual([result('existing').deferredDeletes, result('existing').outbox], [[], {}]);
});
