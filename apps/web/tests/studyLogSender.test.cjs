const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHarness, deferred, tick } = require('./support.cjs');
const path = require('node:path');

const h = createHarness();
const { createStudyLogSender } = h.load(path.resolve(__dirname, '../../../packages/shared/src/studyLogSender.ts'));
const { mergeStudyDays } = h.load(path.resolve(__dirname, '../../../packages/types/src/index.ts'));
const plain = value => JSON.parse(JSON.stringify(value));
async function settled() { for (let i = 0; i < 10; i++) await tick(); }

/** A device whose log is `box.days`; every save makes a new object, which is its version. */
function device(send, days = { '2026-12-27': { p: [1, 1] } }) {
  const box = { days, online: true, merged: [], warnings: 0 };
  const sender = createStudyLogSender({
    canSend: () => box.online,
    versionOf: () => box.days,
    daysOf: () => box.days,
    send,
    merge: async ({ uid }, shared) => { box.merged.push([uid, plain(shared)]); box.days = mergeStudyDays(box.days, shared); },
  });
  const session = uid => { const it = { uid, on: true, active: () => it.on }; return it; };
  return { box, sender, session };
}

test('a log goes once, and again only after a change or a request', async () => {
  let sent = 0;
  const { box, sender, session } = device(async (_uid, days) => { sent++; return days; });
  const a = session('a');
  await sender.send(a);
  await sender.send(a);
  assert.equal(sent, 1);
  box.days = { '2026-12-27': { p: [2, 1] } };
  await sender.send(a);
  assert.equal(sent, 2);
  sender.requestCheck(a);
  await sender.send(a);
  await sender.send(a);
  assert.equal(sent, 3);
});

test('offline nothing goes, and the change waits', async () => {
  let sent = 0;
  const { box, sender, session } = device(async (_uid, days) => { sent++; return days; });
  box.online = false;
  const a = session('a');
  await sender.send(a);
  assert.equal(sent, 0);
  box.online = true;
  await sender.send(a);
  assert.equal(sent, 1);
});

test('one sender per session: a change on the way goes next, not beside it', async () => {
  const reply = deferred();
  const sent = [];
  const { box, sender, session } = device(async (_uid, days) => {
    sent.push(plain(days)['2026-12-27'].p[0]);
    if (sent.length === 1) await reply.promise;
    return days;
  });
  const a = session('a');
  const first = sender.send(a);
  await settled();
  box.days = { '2026-12-27': { p: [2, 1] } };
  await sender.send(a);
  assert.deepEqual(sent, [1]);
  // The first answer brings nothing new, and the later numbers stay.
  reply.resolve();
  await first;
  assert.deepEqual(sent, [1, 2]);
  assert.deepEqual(plain(box.days), { '2026-12-27': { p: [2, 1] } });
});

test('a session that ended holds up nothing and is not sent again', async () => {
  const reply = deferred();
  const sent = [];
  const { sender, session } = device(async (uid, days) => { sent.push(uid); if (uid === 'a') await reply.promise; return days; });
  const a = session('a');
  void sender.send(a);
  a.on = false;
  await sender.send(session('b'));
  assert.deepEqual(sent, ['a', 'b']);
  reply.resolve();
  await settled();
  assert.deepEqual(sent, ['a', 'b']);
});

test('a failure is a warning, and waits for the next change', async () => {
  const { warn } = console;
  let warnings = 0, sent = 0;
  console.warn = () => { warnings++; };
  try {
    const { box, sender, session } = device(async () => { sent++; throw Error('refused'); });
    const a = session('a');
    await sender.send(a);
    await sender.send(a);
    assert.deepEqual([sent, warnings, box.merged.length], [1, 1, 0]);
    box.days = { '2026-12-27': { p: [2, 1] } };
    await sender.send(a);
    assert.equal(sent, 2);
  } finally { console.warn = warn; }
});

test("days from another device are stored and not sent back", async () => {
  let sent = 0;
  const all = { '2026-12-27': { p: [1, 1] }, '2026-12-01': { q: [4, 2] } };
  const { box, sender, session } = device(async () => { sent++; return all; });
  await sender.send(session('a'));
  assert.deepEqual(plain(box.days), all);
  assert.equal(sent, 1);
});
