// The web and mobile sync queues store the same facts in different shapes, with their own code.
// Runs the same random edits and server answers through both, and compares what is sent and kept.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHarness, seed } = require('./support.cjs');
const mobile = require('../../mobile/tests/helpers.cjs');

const SEEDS = Number(process.env.PARITY_SEEDS) || 120;
const FIRST_SEED = Number(process.env.PARITY_FIRST_SEED) || 1;
const ROUNDS = 5;
const MAX_SENDS = 3;

function random(seedValue) {
  let state = seedValue;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { chance: (p) => next() < p, int: (n) => Math.floor(next() * n), pick: (items) => items[Math.floor(next() * items.length)] };
}

const seedData = () => ({
  folders: [{ id: 'f1', userId: 'a', title: 'folder', createdAt: 1 }],
  sets: ['s1', 's2'].map((id) => ({ id, userId: 'a', folderId: 'f1', title: id, createdAt: 1, updatedAt: 1 })),
  cards: ['c1', 'c2', 'c3', 'c4'].map((id, i) => ({ id, userId: 'a', setId: i < 3 ? 's1' : 's2', order: i % 3,
    termRichText: id, definitionRichText: 'old', contentVersion: i % 2 ? `seed-${id}` : undefined })),
});

function webSide(onSend) {
  const storage = new Map([['flashcards_account_v1:user:a', JSON.stringify({ ...seed.snapshot(), ...seedData() })]]);
  const h = createHarness({
    commitChanges: (sent, _uid, _active, record) => onSend(webQueue(sent.pendingSync, sent.pendingVersions), record),
    fetchAllData: async () => { throw Error('no pull'); },
  }, storage);
  h.context.Date = Date;
  h.navigator.onLine = false;
  const state = h.store.getState;
  state().setUser({ uid: 'a' });
  return {
    data: state,
    queue: () => webQueue(state().pendingSync, state().pendingVersions),
    edit: (id, definitionRichText) => state().updateCard(id, { definitionRichText }),
    rate: (id, correct) => state().recordReview(id, { kind: 'choice', correct }),
    deleteCard: (id) => state().deleteCard(id),
    reset: (id) => state().resetSetProgress(id),
    saveSet: (id, data, cards) => state().saveSetWithCards(id ?? null, data, cards),
    rename: (id, data) => state().updateSet(id, data),
    deleteSet: (id) => state().deleteSet(id),
    archive: (id, archived) => state().setFolderArchived(id, archived),
    deleteFolder: (id, contents) => state().deleteFolder(id, contents),
    sync: async () => {
      h.navigator.onLine = true;
      await state().initCloudSync();
      h.navigator.onLine = false;
    },
  };
}

function webQueue(pending, versions) {
  const queue = {};
  for (const [kind, upserts, deletes] of [['folders', 'folderIds', 'deletedFolderIds'], ['sets', 'setIds', 'deletedSetIds'],
    ['cards', 'cardIds', 'deletedCardIds']]) {
    for (const id of pending[deletes]) queue[`${kind}:${id}`] = { deleted: true, state: pending.writeStates?.[`${kind}:${id}`] };
    for (const id of pending[upserts]) {
      const key = `${kind}:${id}`;
      const progressOnly = kind === 'cards' && Boolean(pending.learnedOnlyCardIds?.includes(id));
      queue[key] = { deleted: false, state: pending.writeStates?.[key], progressOnly,
        progressChanged: kind === 'cards' && Boolean(pending.progressChangedCardIds?.includes(id)),
        contentIsLatest: kind === 'cards' && !progressOnly && (pending.cardContentVersions?.[id] ?? versions[key]) === versions[key] };
    }
  }
  return queue;
}

async function mobileSide(onSend) {
  const map = new Map([[mobile.accountKey('a'), JSON.stringify({ ...mobile.emptySnapshot(), ...seedData() })]]);
  const { store, cloud } = mobile.harness({
    push: (_uid, sent, _active, _onImage, record) => onSend(mobileQueue(sent.outbox), record),
    pull: async () => { throw Error('no pull'); },
  }, map);
  await store.switchUser(mobile.user('a'));
  return {
    data: store.getState,
    queue: () => mobileQueue(store.getState().outbox),
    edit: (id, definitionRichText) => store.updateCard(id, { definitionRichText }),
    rate: (id, correct) => store.recordReview(id, { kind: 'choice', correct }),
    deleteCard: (id) => store.deleteCard(id),
    reset: (id) => store.resetProgress(id),
    saveSet: (id, data, cards) => store.saveSet(id, data, cards),
    rename: (id, data) => store.updateSetInfo(id, data),
    deleteSet: (id) => store.deleteSet(id),
    archive: (id, archived) => store.setFolderArchived(id, archived),
    deleteFolder: (id, contents) => store.deleteFolder(id, contents),
    sync: async () => {
      cloud.available = true;
      await store.sync();
      cloud.available = false;
    },
  };
}

function mobileQueue(outbox) {
  return Object.fromEntries(Object.entries(outbox).map(([key, item]) => [key, item.deleted
    ? { deleted: true, state: item.writeState }
    : { deleted: false, state: item.writeState, progressOnly: Boolean(item.learnedOnly), progressChanged: Boolean(item.progressChanged),
      contentIsLatest: item.kind === 'cards' && !item.learnedOnly && (item.contentRevision ?? item.revision) === item.revision }]));
}

/**
 * Two answers the sides are known to keep differently. Neither loses a card, so they are not given here.
 * - A conflict for a card deleted meanwhile: mobile marks the delete `existing`, web leaves it `attempted`.
 * - A missing card kept as a copy after a progress reset: only mobile keeps `progressChanged` on the copy.
 */
function knownDifference(outcome, queued, card) {
  if (outcome === 'conflict') return Boolean(queued?.deleted);
  return outcome === 'missing' && Boolean(queued?.progressChanged) && !card?.memory;
}

/** Plays one seed on one side. IDs differ between the sides, so the log names things by label. */
async function play(createSide, seedValue) {
  const rng = random(seedValue);
  const log = [];
  const labels = new Map(); // `kind:id` -> label
  const copies = new Map(); // card text -> number of IDs it has had
  let counter = 0;
  let sends = 0;
  const label = (key) => labels.get(key) ?? key;
  const name = (kind, id, text) => { if (!labels.has(`${kind}:${id}`)) labels.set(`${kind}:${id}`, text); };
  /** Card texts never change, so a card saved again under a fresh ID is recognized as its copy. */
  const learnCards = () => {
    for (const { id, termRichText } of side.data().cards) {
      if (labels.has(`cards:${id}`)) continue;
      const copy = (copies.get(termRichText) ?? 0) + 1;
      copies.set(termRichText, copy);
      name('cards', id, `${termRichText}#${copy}`);
    }
  };
  const sorted = (entries) => Object.fromEntries([...entries].sort(([a], [b]) => (a < b ? -1 : 1)));
  const queueLog = (queue) => sorted(Object.entries(queue).map(([key, value]) => [label(key), value]));
  const snapshot = () => {
    learnCards();
    const { folders, sets, cards, cardConflicts } = side.data();
    return {
      folders: folders.map((item) => [label(`folders:${item.id}`), Boolean(item.archivedAt)]),
      sets: sets.map((item) => [label(`sets:${item.id}`), item.title, item.folderId ?? null]).sort(),
      cards: sorted(cards.map((card) => [label(`cards:${card.id}`), { set: label(`sets:${card.setId}`), order: card.order,
        text: card.definitionRichText, version: card.contentVersion ?? null, reps: card.memory?.reps ?? 0 }])),
      conflicts: sorted(Object.entries(cardConflicts ?? {}).map(([id, card]) => [label(`cards:${id}`), card.definitionRichText])),
      queue: queueLog(side.queue()),
    };
  };
  const byLabel = (kind) => [...side.data()[kind]].sort((a, b) => (label(`${kind}:${a.id}`) < label(`${kind}:${b.id}`) ? -1 : 1));
  const newCard = () => ({ termRichText: `n${++counter}`, definitionRichText: 'new' });

  const act = async () => {
    learnCards();
    const [cards, sets, folders] = ['cards', 'sets', 'folders'].map(byLabel);
    const action = rng.int(20);
    const card = cards.length ? rng.pick(cards) : undefined;
    const cardSet = sets.length ? rng.pick(sets) : undefined;
    const text = `t${++counter}`;
    if (action < 6 && card) await side.edit(card.id, text);
    else if (action < 11 && card) await side.rate(card.id, rng.chance(0.5));
    else if (action < 13 && card) await side.deleteCard(card.id);
    else if (action === 13 && cardSet) await side.reset(cardSet.id);
    else if (action === 14) name('sets', await side.saveSet(undefined, { title: text }, [newCard(), newCard()]), text);
    else if (action === 15 && cardSet) {
      const own = cards.filter((item) => item.setId === cardSet.id).sort((a, b) => a.order - b.order);
      await side.saveSet(cardSet.id, { title: cardSet.title, folderId: cardSet.folderId }, [...own, newCard()]);
    } else if (action === 16 && cardSet) await side.rename(cardSet.id, { title: text, folderId: cardSet.folderId });
    else if (action === 17 && cardSet && rng.chance(0.5)) await side.deleteSet(cardSet.id);
    else if (action === 18 && folders.length) await side.archive(folders[0].id, !folders[0].archivedAt);
    else if (action === 19 && folders.length && rng.chance(0.3)) await side.deleteFolder(folders[0].id, rng.chance(0.5));
    learnCards();
    log.push(['act', action, snapshot()]);
  };

  const onSend = async (queue, record) => {
    learnCards();
    log.push(['send', queueLog(queue)]);
    if (++sends > MAX_SENDS) throw Error('unavailable');
    const sentCards = new Map(side.data().cards.map((card) => [card.id, card]));
    for (let i = rng.int(4); i > 0; i--) await act();
    const results = [];
    let failed = false;
    for (const key of Object.keys(queue).sort((a, b) => (label(a) < label(b) ? -1 : 1))) {
      const { deleted, progressOnly } = queue[key];
      const [kind, id] = key.split(':');
      const roll = rng.int(10);
      const version = `v${++counter}`;
      if (deleted || progressOnly) {
        if (roll < 6) results.push({ key, outcome: 'written' });
        else if (roll < 9) results.push({ key, outcome: 'missing' });
        else failed = true; // No answer for this one.
      } else if (kind !== 'cards') {
        if (roll < 8) results.push({ key, outcome: 'written' });
        else { failed = true; results.push({ key, outcome: 'not-sent' }); }
      } else if (roll < 5) results.push({ key, outcome: 'written', contentVersion: version });
      else if (roll < 7) {
        const { memory: _memory, ...card } = sentCards.get(id);
        results.push({ key, outcome: 'conflict', serverCard: { ...card, definitionRichText: `server-${version}`, contentVersion: version } });
      } else if (roll < 8 && sentCards.get(id).contentVersion) results.push({ key, outcome: 'missing' });
      else { failed = true; results.push({ key, outcome: 'not-sent' }); }
    }
    const current = side.queue();
    for (const result of results) {
      const { key, outcome } = result;
      const card = side.data().cards.find(({ id }) => key === `cards:${id}`);
      if (!queue[key].deleted && knownDifference(outcome, current[key], card)) {
        failed = true;
        result.outcome = 'not-sent';
      }
    }
    const middle = rng.int(results.length + 1);
    await record(results.slice(0, middle));
    await record(results.slice(middle));
    log.push(['answer', results.map(({ key, outcome }) => [label(key), outcome]), snapshot()]);
    if (failed) throw Error('unavailable');
    return [];
  };

  const side = await createSide(onSend);
  for (let round = 0; round < ROUNDS; round++) {
    for (let i = 1 + rng.int(4); i > 0; i--) await act();
    sends = 0;
    await side.sync();
    log.push(['synced', snapshot()]);
  }
  return JSON.parse(JSON.stringify(log));
}

test(`web and mobile queues agree over ${SEEDS} random sync histories`, async (t) => {
  // Deferred deletes schedule retries; this test starts every sync itself.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const outcomes = new Set();
  const different = [];
  for (let seedValue = FIRST_SEED; seedValue < FIRST_SEED + SEEDS; seedValue++) {
    const web = await play(webSide, seedValue);
    const native = await play(mobileSide, seedValue);
    for (const [type, results] of web) if (type === 'answer') for (const [, outcome] of results) outcomes.add(outcome);
    const step = web.findIndex((entry, i) => JSON.stringify(entry) !== JSON.stringify(native[i]));
    if (step !== -1 || web.length !== native.length) different.push({ seedValue, step, before: web[step - 1], web: web[step], mobile: native[step] });
  }
  assert.deepEqual([...outcomes].sort(), ['conflict', 'missing', 'not-sent', 'written']);
  if (different.length) {
    const { seedValue, step, before, web, mobile: native } = different.sort((a, b) => a.step - b.step)[0];
    assert.deepEqual(web, native, `${different.length} of ${SEEDS} histories differ; shortest: seed ${seedValue}, step ${step}, after ${JSON.stringify(before)}`);
  }
});
