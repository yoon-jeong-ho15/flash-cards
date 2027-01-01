import { sameValue, upgradeStoredCard } from '@flashcards/types';
import type { ImageFiles } from './imageFiles';
import { convertSnapshot, parseSnapshot, unreadable } from './legacySnapshot';
import { cardImageUrls, externalizeCard, localImageName, localImageRef } from './localImages';
import { kinds } from './syncQueue';
import { accountKey, emptySnapshot, type AccountStorage, type Card, type Data, type Draft, type Kind, type Operation, type Preferences, type Snapshot } from './types';

type Params = Array<string | number>;
export interface Database {
  exec(sql: string): Promise<void>;
  run(sql: string, params: Params): Promise<void>;
  all<T>(sql: string, params?: Params): Promise<T[]>;
  /** Undoes everything if `work` throws. */
  transaction<T>(work: () => Promise<T>): Promise<T>;
}
/** The AsyncStorage values of earlier versions. Only ever read. */
export interface LegacySource {
  getItem(key: string): Promise<string | null>;
  getAllKeys(): Promise<readonly string[]>;
}

const movedDifferently = '옮긴 자료가 이전 자료와 달라 저장하지 않았습니다. 이전 자료는 그대로 있습니다.';
const newerApp = '이 자료는 더 새로운 앱에서 저장되었습니다. 앱을 업데이트해 주세요.';
/** Why an account cannot be opened, in words for the user. Any other message comes from a library. */
export const openErrors: readonly string[] = [unreadable, movedDifferently, newerApp];

const version = 1;
const tables = `
CREATE TABLE accounts (
  account TEXT PRIMARY KEY,        -- 'guest' or 'user:<uid>'
  revision INTEGER NOT NULL,
  preferences TEXT NOT NULL        -- JSON, with today's list and the study log
);
CREATE TABLE items (
  account TEXT NOT NULL,
  kind TEXT NOT NULL,              -- 'folders' | 'sets' | 'cards'
  id TEXT NOT NULL,
  body TEXT NOT NULL,              -- JSON of one item
  PRIMARY KEY (account, kind, id)
);
CREATE TABLE outbox (
  account TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL,
  PRIMARY KEY (account, key)
);
CREATE TABLE card_conflicts (
  account TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL,
  PRIMARY KEY (account, id)
);
CREATE TABLE image_urls (          -- uploaded pictures: remote URL to this device's file
  account TEXT NOT NULL, url TEXT NOT NULL, name TEXT NOT NULL,
  PRIMARY KEY (account, url)
);
CREATE TABLE drafts (
  account TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL,
  PRIMARY KEY (account, key)
);`;

const accountOf = (uid?: string) => uid ? `user:${uid}` : 'guest';
/** The account a draft key belongs to; see FlashcardStore.draftKey. */
function draftAccount(key: string): { account: string; uid?: string } {
  const match = key.match(/:(guest|user:(.+?)):draft:/);
  const uid = match?.[2];
  if (!match || !key.startsWith(`${accountKey(uid)}:draft:`)) throw new Error('잘못된 임시 저장 키입니다.');
  return { account: accountOf(uid), uid };
}

/** Runs `read`, reporting broken stored content with one message. */
function reading<T>(read: () => T): T {
  try { return read(); } catch { throw new Error(unreadable); }
}
function parseObject<T extends object>(body: string): T {
  const value: unknown = JSON.parse(body);
  if (typeof value !== 'object' || !value || Array.isArray(value)) throw new Error(unreadable);
  return value as T;
}
const parseCard = (body: string) => upgradeStoredCard(parseObject<Card>(body));

const byId = <T extends { id: string }>(items: T[]) => new Map(items.map(item => [item.id, item]));
const entries = <T>(record: Record<string, T> = {}) => new Map(Object.entries(record));
/** Entries are compared by reference: the store makes a new object for every change. */
function difference<T>(before: Map<string, T>, after: Map<string, T>) {
  return {
    changed: [...after].filter(([key, value]) => before.get(key) !== value),
    removed: [...before.keys()].filter(key => !after.has(key)),
  };
}

async function writeAccount(db: Database, account: string, { revision, preferences }: Pick<Snapshot, 'revision' | 'preferences'>) {
  await db.run(`INSERT INTO accounts (account, revision, preferences) VALUES (?, ?, ?)
    ON CONFLICT (account) DO UPDATE SET revision = excluded.revision, preferences = excluded.preferences`,
  [account, revision, JSON.stringify(preferences)]);
}

async function writeItems<K extends Kind>(db: Database, account: string, kind: K, before: Data[K], after: Data[K]) {
  if (before === after) return;
  const { changed, removed } = difference(byId<Data[K][number]>(before), byId<Data[K][number]>(after));
  for (const [id, item] of changed) {
    await db.run('INSERT INTO items (account, kind, id, body) VALUES (?, ?, ?, ?) ON CONFLICT (account, kind, id) DO UPDATE SET body = excluded.body',
      [account, kind, id, JSON.stringify(item)]);
  }
  for (const id of removed) await db.run('DELETE FROM items WHERE account = ? AND kind = ? AND id = ?', [account, kind, id]);
}

/** The tables that hold one record of the snapshot each, as key and value columns. */
const recordTables = {
  outbox: ['key', 'body'],
  card_conflicts: ['id', 'body'],
  image_urls: ['url', 'name'],
} as const;
async function writeRecord<T>(db: Database, account: string, table: keyof typeof recordTables,
  before: Record<string, T> | undefined, after: Record<string, T> | undefined, stored: (value: T) => string) {
  if (before === after) return;
  const [key, value] = recordTables[table];
  const { changed, removed } = difference(entries(before), entries(after));
  for (const [id, entry] of changed) {
    await db.run(`INSERT INTO ${table} (account, ${key}, ${value}) VALUES (?, ?, ?) ON CONFLICT (account, ${key}) DO UPDATE SET ${value} = excluded.${value}`,
      [account, id, stored(entry)]);
  }
  for (const id of removed) await db.run(`DELETE FROM ${table} WHERE account = ? AND ${key} = ?`, [account, id]);
}
const writeImageNames = (db: Database, account: string, before: Snapshot['imageNames'], after: Snapshot['imageNames']) =>
  writeRecord(db, account, 'image_urls', before, after, name => name);

/** Null if the account has no row yet. */
async function readAccount(db: Database, account: string): Promise<Snapshot | null> {
  const [row] = await db.all<{ revision: number; preferences: string }>('SELECT revision, preferences FROM accounts WHERE account = ?', [account]);
  if (!row) return null;
  const items = await db.all<{ kind: Kind; body: string }>('SELECT kind, body FROM items WHERE account = ? ORDER BY id', [account]);
  const outbox = await db.all<{ key: string; body: string }>('SELECT key, body FROM outbox WHERE account = ? ORDER BY key', [account]);
  const conflicts = await db.all<{ id: string; body: string }>('SELECT id, body FROM card_conflicts WHERE account = ? ORDER BY id', [account]);
  const images = await db.all<{ url: string; name: string }>('SELECT url, name FROM image_urls WHERE account = ? ORDER BY url', [account]);
  // A missing card would look like a deleted one, so one broken row fails the account.
  return reading(() => {
    const read = <T extends object>(kind: Kind, parse: (body: string) => T) => items.filter(item => item.kind === kind).map(item => parse(item.body));
    return {
      // Screens show folders in this order. The sort keeps equal times in id order.
      folders: read('folders', body => parseObject<Data['folders'][number]>(body)).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0)),
      sets: read('sets', body => parseObject<Data['sets'][number]>(body)),
      cards: read('cards', parseCard),
      imageNames: Object.fromEntries(images.map(({ url, name }) => [url, name])),
      cardConflicts: Object.fromEntries(conflicts.map(({ id, body }) => [id, parseCard(body)])),
      revision: row.revision,
      outbox: Object.fromEntries(outbox.map(({ key, body }) => [key, parseObject<Operation>(body)])),
      preferences: parseObject<Preferences>(row.preferences),
    };
  });
}

/** Rows written before an account's first load would be in the way of moving its old data. */
async function requireLoaded(db: Database, account: string) {
  if (!(await db.all('SELECT 1 FROM accounts WHERE account = ?', [account])).length) throw new Error('불러오지 않은 계정에는 저장할 수 없습니다.');
}

type SaveImage = (dataUrl: string) => Promise<string | null>;
async function externalizeDraft(draft: Draft, save: SaveImage): Promise<Draft> {
  const cards = [];
  for (const card of draft.cards) cards.push(await externalizeCard(card, save));
  return { ...draft, cards };
}
async function writeDraftRow(db: Database, account: string, key: string, draft: Draft) {
  await db.run('INSERT INTO drafts (account, key, body) VALUES (?, ?, ?) ON CONFLICT (account, key) DO UPDATE SET body = excluded.body',
    [account, key, JSON.stringify(draft)]);
}

/** The account's old drafts with their pictures as files. `skipped` counts those that cannot be read. */
async function readOldDrafts(legacy: LegacySource, uid: string | undefined, save: SaveImage) {
  const drafts: Record<string, Draft> = {};
  let skipped = 0;
  for (const key of await legacy.getAllKeys()) {
    if (!key.startsWith(`${accountKey(uid)}:draft:`)) continue;
    let draft: Draft;
    try {
      draft = parseObject<Draft>(await legacy.getItem(key) ?? 'null');
      if (!Array.isArray(draft.cards) || !draft.cards.every(card => typeof card === 'object' && card)) throw new Error(unreadable);
    } catch { skipped++; continue; }
    // Outside the try: a picture that cannot be written fails the move.
    drafts[key] = await externalizeDraft(draft, save);
  }
  return { drafts, skipped };
}

/** The items of each kind by id: readAccount sets its own order, so the order is not compared. */
const keyed = (snapshot: Snapshot) => ({
  ...snapshot,
  ...Object.fromEntries(kinds.map(kind => [kind, Object.fromEntries(byId<Data[Kind][number]>(snapshot[kind]))])),
});

/**
 * Copies the account from the old storage, which stays as it is. The account's row is written with everything else,
 * so after a failure the next load starts over; files already saved keep their names and are used again.
 */
async function moveAccount(db: Database, legacy: LegacySource, images: ImageFiles, uid?: string) {
  const save: SaveImage = dataUrl => images.saveDataUrl(uid, dataUrl);
  const raw = await legacy.getItem(accountKey(uid));
  const snapshot = raw === null ? emptySnapshot() : await convertSnapshot(reading(() => parseSnapshot(raw)), save);
  // A draft may be there before anything else was saved.
  const { drafts, skipped } = await readOldDrafts(legacy, uid, save);

  const account = accountOf(uid);
  return db.transaction(async () => {
    const empty = emptySnapshot();
    for (const kind of kinds) await writeItems(db, account, kind, empty[kind], snapshot[kind]);
    await writeRecord(db, account, 'outbox', empty.outbox, snapshot.outbox, JSON.stringify);
    await writeRecord(db, account, 'card_conflicts', empty.cardConflicts, snapshot.cardConflicts, JSON.stringify);
    await writeImageNames(db, account, empty.imageNames, snapshot.imageNames);
    for (const [key, draft] of Object.entries(drafts)) await writeDraftRow(db, account, key, draft);
    await writeAccount(db, account, snapshot);

    const saved = await readAccount(db, account);
    const rows = await db.all<{ key: string; body: string }>('SELECT key, body FROM drafts WHERE account = ?', [account]);
    const savedDrafts = reading(() => Object.fromEntries(rows.map(({ key, body }) => [key, parseObject<Draft>(body)])));
    if (!saved || !sameValue(keyed(saved), keyed(snapshot)) || !sameValue(savedDrafts, drafts)) {
      throw new Error(movedDifferently);
    }
    return { snapshot: saved, skippedDrafts: skipped };
  });
}

async function prepare(db: Database) {
  const [{ user_version: found }] = await db.all<{ user_version: number }>('PRAGMA user_version');
  if (found > version) throw new Error(newerApp);
  // A saved answer must survive a power loss.
  await db.exec('PRAGMA journal_mode = WAL');
  await db.exec('PRAGMA synchronous = FULL');
  if (found === version) return;
  await db.transaction(async () => {
    await db.exec(tables);
    await db.exec(`PRAGMA user_version = ${version}`);
  });
}

export function createAccountStorage({ open, images, legacy }: { open: () => Promise<Database>; images: ImageFiles; legacy: LegacySource }): AccountStorage {
  let opened: Database | undefined;
  let prepared = false;
  /** Failures are not remembered, so the next call tries again. */
  const database = async () => {
    opened ??= await open();
    if (!prepared) { await prepare(opened); prepared = true; }
    return opened;
  };
  // One connection serves everything: a query let in during a transaction would become part of it.
  // Only the functions returned below may call this, and never each other, or they would wait for themselves.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(job: (db: Database) => Promise<T>): Promise<T> => {
    const result = queue.then(async () => job(await database()));
    queue = result.catch(() => {});
    return result;
  };

  return {
    load: uid => serial(async db => {
      const saved = await readAccount(db, accountOf(uid));
      return saved ? { snapshot: saved, skippedDrafts: 0 } : moveAccount(db, legacy, images, uid);
    }),
    save: (uid, before, after) => serial(db => db.transaction(async () => {
      const account = accountOf(uid);
      await requireLoaded(db, account);
      for (const kind of kinds) await writeItems(db, account, kind, before[kind], after[kind]);
      await writeRecord(db, account, 'outbox', before.outbox, after.outbox, JSON.stringify);
      await writeRecord(db, account, 'card_conflicts', before.cardConflicts, after.cardConflicts, JSON.stringify);
      await writeImageNames(db, account, before.imageNames, after.imageNames);
      if (before.revision !== after.revision || before.preferences !== after.preferences) await writeAccount(db, account, after);
    })),
    cleanImages: (uid, snapshot) => serial(async db => {
      const account = accountOf(uid);
      const imageNames = snapshot.imageNames ?? {};
      const used = new Set<string>();
      const collect = (card: Parameters<typeof cardImageUrls>[0]) => cardImageUrls(card).forEach(url => used.add(url));
      const drafts = await db.all<{ body: string }>('SELECT body FROM drafts WHERE account = ?', [account]);
      try {
        for (const { body } of drafts) parseObject<Draft>(body).cards.forEach(collect);
      } catch { return imageNames; } // An unreadable draft may use any of the pictures.
      snapshot.cards.forEach(collect);
      Object.values(snapshot.cardConflicts ?? {}).forEach(collect);

      let stored: Set<string>;
      try { stored = await images.names(uid); }
      catch (error) { console.warn('Failed to list the pictures', error); return imageNames; }
      // Without its file a picture is shown from the remote address. A card that names the lost file needs the pair:
      // its upload takes the address from it.
      const remaining = Object.fromEntries(Object.entries(imageNames)
        .filter(([url, name]) => used.has(url) && (stored.has(name) || used.has(localImageRef(name)))));
      await db.transaction(() => writeImageNames(db, account, imageNames, remaining));
      const localNames = [...used].map(localImageName).filter(name => name !== null);
      // The addresses are gone already, so report them even if a file stays until the next cleaning.
      await images.clean(uid, new Set([...localNames, ...Object.values(remaining)])).catch(error => console.warn('Failed to delete unused pictures', error));
      return remaining;
    }),
    readDraft: key => serial(async db => {
      const [row] = await db.all<{ body: string }>('SELECT body FROM drafts WHERE account = ? AND key = ?', [draftAccount(key).account, key]);
      return row ? reading(() => parseObject<Draft>(row.body)) : null;
    }),
    writeDraft: (key, draft) => serial(async db => {
      const { account, uid } = draftAccount(key);
      await requireLoaded(db, account);
      await writeDraftRow(db, account, key, await externalizeDraft(draft, dataUrl => images.saveDataUrl(uid, dataUrl)));
    }),
    removeDraft: key => serial(db => db.run('DELETE FROM drafts WHERE account = ? AND key = ?', [draftAccount(key).account, key])),
  };
}
