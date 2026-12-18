import {
  decideMissingCardSync, effectiveMemory, familiarityFromLegacy, gradeOf, memoryFromStored, PROGRESS_FIELDS, reviewMemory, sameProgress,
  shouldPromoteCardToLearnedOnly, type FamiliarityEvent, type RecordSyncWrites,
} from '@flashcards/types';
import { accountKey, emptySnapshot, type Card, type CardInput, type Data, type SetInput, type Draft, type Kind,
  type Operation, type Preferences, type Snapshot, type State, type Storage, type Transport, type UserProfile } from './types';
import { mergeCardImage, mapSources } from './imageSync';
import { hasContent } from './content';

const kinds: Kind[] = ['folders', 'sets', 'cards'];
const conflictMessage = '다른 탭 또는 기기에서 저장한 카드가 반영되었습니다. 충돌한 편집은 이 기기에 보관했습니다.';
const deleteRetryInterval = 5_000;
const maxDeleteRetryInterval = 300_000;
const message = (error: unknown) => error instanceof Error ? error.message : '저장 중 오류가 발생했습니다.';
const snapshotOf = (s: State): Snapshot => ({ folders: s.folders, sets: s.sets, cards: s.cards,
  imageCache: s.imageCache, cardConflicts: s.cardConflicts, outbox: s.outbox, revision: s.revision, preferences: s.preferences });

const unreadable = '기기에 저장된 데이터를 읽을 수 없습니다. 저장소를 확인한 뒤 다시 시도해 주세요.';
type LegacyPreferences = Preferences & { lastStudiedDeckId?: string; deckSort?: Preferences['setSort']; folderDeckSort?: Preferences['folderSetSort'] };
type LegacySnapshot = Omit<Partial<Snapshot>, 'preferences'> & { decks?: Snapshot['sets']; preferences?: LegacyPreferences };
const withSetId = (card: Card & { deckId?: string }): Card => {
  if (!('deckId' in card)) return card;
  const { deckId, ...rest } = card;
  return { ...rest, setId: rest.setId ?? deckId ?? '' };
};
const isProgressField = (key: string) => (PROGRESS_FIELDS as readonly string[]).includes(key);
const hasScore = (card: Card) => card.familiarity !== undefined || card.familiarityAt !== undefined || card.memory !== undefined;
// Stored cards may predate familiarity: a legacy learned flag without a score reads as 75.
// The legacy flag is dropped from the in-memory card, and a malformed stored memory is dropped
// so the legacy score (if any) stands in for it.
const readStoredCard = (stored: Card & { deckId?: string }): Card => {
  const { familiarity, familiarityAt, learned, memory: storedMemory, ...card } = withSetId(stored) as Card & { learned?: boolean };
  const memory = memoryFromStored(storedMemory);
  return { ...card, ...familiarityFromLegacy({ familiarity, familiarityAt, learned }), ...(memory && { memory }) };
};
/** Reads a stored snapshot, upgrading data saved before decks were renamed to sets. */
export function parseSnapshot(raw: string): Snapshot {
  const { decks, preferences: legacyPreferences = {}, ...rest } = JSON.parse(raw) as LegacySnapshot;
  const { lastStudiedDeckId, deckSort, folderDeckSort, ...preferences } = legacyPreferences;
  const outbox = rest.outbox && Object.fromEntries(Object.entries(rest.outbox).map(([key, operation]) =>
    (operation.kind as string) === 'decks'
      ? [`sets:${operation.id}`, { ...operation, kind: 'sets' as const }]
      : [key, operation]));
  const snapshot = {
    ...rest,
    sets: rest.sets ?? decks,
    cards: Array.isArray(rest.cards) ? rest.cards.map(readStoredCard) : rest.cards,
    cardConflicts: rest.cardConflicts && Object.fromEntries(Object.entries(rest.cardConflicts).map(([id, card]) => [id, readStoredCard(card)])),
    outbox,
    preferences: {
      ...preferences,
      ...(preferences.lastStudiedSetId ?? lastStudiedDeckId ? { lastStudiedSetId: preferences.lastStudiedSetId ?? lastStudiedDeckId } : {}),
      ...(preferences.setSort ?? deckSort ? { setSort: preferences.setSort ?? deckSort } : {}),
      ...(preferences.folderSetSort ?? folderDeckSort ? { folderSetSort: preferences.folderSetSort ?? folderDeckSort } : {}),
    },
  } as Snapshot;
  if (!kinds.every(k => Array.isArray(snapshot[k])) || !snapshot.outbox || !Number.isFinite(snapshot.revision)) throw new Error(unreadable);
  return snapshot;
}

/** Serialized durable mutations. No UI or network write is acknowledged before local persistence. */
export class FlashcardStore {
  private state: State = { ...emptySnapshot(), user: null, ready: false, online: true,
    status: 'offline', error: null, lastSyncedAt: null, session: 0 };
  private listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private running: Promise<void> | null = null;
  private pullRequested = false;
  private deleteRetry: ReturnType<typeof setTimeout> | undefined;
  private deleteRetryDelay = deleteRetryInterval;
  constructor(private storage: Storage, private transport: Transport, private uuid: () => string) {}
  getState = () => this.state;
  resolveImage = (url: string) => this.state.imageCache?.[url] || url;
  displayHTML = (html: string) => mapSources(html, this.resolveImage);
  canonicalHTML = (html: string) => {
    const urls = new Map(Object.entries(this.state.imageCache || {}).map(([url, data]) => [data, url]));
    return mapSources(html, value => urls.get(value) || value);
  };
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private publish(update: Partial<State>) { this.state = { ...this.state, ...update }; this.listeners.forEach(fn => fn()); }
  private serial<T>(job: () => Promise<T>): Promise<T> {
    const result = this.queue.then(job);
    this.queue = result.catch(() => {});
    return result;
  }
  private async persist(snapshot: Snapshot, uid?: string) { await this.storage.setItem(accountKey(uid), JSON.stringify(snapshot)); }
  switchUser = (user: UserProfile | null): Promise<void> => {
    this.publish({ ready: false });
    return this.serial(async () => {
      const session = this.state.session + 1;
      this.publish({ ...emptySnapshot(), user, session, ready: false, error: null, status: 'offline', lastSyncedAt: null });
      try {
        const raw = await this.storage.getItem(accountKey(user?.uid));
        const saved: Snapshot = raw ? parseSnapshot(raw) : emptySnapshot();
        this.publish({ folders: saved.folders, sets: saved.sets, cards: saved.cards,
          imageCache: saved.imageCache || {}, cardConflicts: saved.cardConflicts || {}, revision: saved.revision, outbox: saved.outbox, preferences: saved.preferences || {}, ready: true });
      } catch (error) { this.publish({ error: message(error) }); throw error; }
    }).then(() => { void this.sync(); });
  };
  setOnline = (online: boolean) => {
    this.publish({ online, ...(!online ? { status: 'offline' as const } : {}) });
    if (online) void this.sync();
    else clearTimeout(this.deleteRetry);
  };
  private canSync() { return this.state.ready && this.state.online && this.transport.available && Boolean(this.state.user); }
  private mutate<T>(change: (s: State) => { data: Data; result: T }, cardChange?: 'progress'): Promise<T> {
    const session = this.state.session;
    return this.serial(async () => {
      const before = this.state;
      if (!before.ready || session !== before.session) throw new Error('계정이 변경되었습니다. 다시 시도해 주세요.');
      const { data, result } = change(before);
      const revision = before.revision + 1;
      const outbox = { ...before.outbox };
      for (const kind of kinds) {
        if (data[kind] === before[kind]) continue;
        const old = new Map<string, unknown>(before[kind].map(item => [item.id, item]));
        const ids = new Set(data[kind].map(item => item.id));
        for (const item of data[kind]) {
          const previous = old.get(item.id);
          if (previous === item) continue;
          const key = `${kind}:${item.id}`;
          const queued = outbox[key];
          const operation: Operation = { kind, id: item.id, revision, deleted: false,
            writeState: queued ? queued.writeState : previous ? 'existing' : 'unsent' };
          if (kind === 'cards') {
            if (previous) {
              const oldCard = previous as Card;
              const card = item as Card;
              const sameContent = (Object.keys({ ...oldCard, ...card }) as (keyof Card)[])
                .every(key => isProgressField(key) || Object.is(oldCard[key], card[key]));
              if (sameContent && sameProgress(oldCard, card) && cardChange !== 'progress') continue;
              if (sameContent && (!queued || queued.learnedOnly)) operation.learnedOnly = true;
              else if (sameContent && queued) operation.contentRevision = queued.contentRevision ?? queued.revision;
              else operation.contentRevision = revision;
              if (queued?.progressChanged || cardChange === 'progress' || !sameProgress(oldCard, card)) {
                operation.progressChanged = true;
              }
            } else {
              operation.contentRevision = revision;
              if (queued?.progressChanged || hasScore(item as Card)) operation.progressChanged = true;
            }
          }
          outbox[key] = operation;
        }
        for (const id of old.keys()) {
          if (ids.has(id)) continue;
          const key = `${kind}:${id}`;
          const queued = outbox[key];
          if (queued?.writeState === 'unsent') delete outbox[key];
          else outbox[key] = { kind, id, revision, deleted: true,
            writeState: queued && queued.writeState !== 'existing' ? 'attempted' : 'existing' };
        }
      }
      const next: Snapshot = { folders: data.folders, sets: data.sets, cards: data.cards,
        imageCache: before.imageCache, cardConflicts: before.cardConflicts, revision, outbox, preferences: before.preferences };
      try { await this.persist(next, before.user?.uid); }
      catch (error) { this.publish({ error: '기기 저장에 실패했습니다. 저장 공간을 확인해 주세요.' }); throw error; }
      this.publish({ ...next, error: null });
      return result;
    }).then(result => { void this.sync(false); return result; });
  }
  saveFolder = (id: string | undefined, title: string, description: string, style: { color?: string | null; icon?: string | null } = {}) => this.mutate(s => {
    if (!title.trim()) throw new Error('폴더 제목을 입력해 주세요.');
    if (id && !s.folders.some(f => f.id === id)) throw new Error('폴더를 찾을 수 없습니다.');
    const folderId = id || `folder-${this.uuid()}`;
    return { data: { ...s, folders: id ? s.folders.map(f => f.id === id ? { ...f, title: title.trim(), description: description.trim(), color: style.color || undefined, icon: style.icon || undefined } : f) :
      [...s.folders, { id: folderId, title: title.trim(), description: description.trim(), color: style.color || undefined, icon: style.icon || undefined, createdAt: Date.now(), userId: s.user?.uid }] }, result: folderId };
  });
  /** Archiving hides the folder and its sets from the library and today's study; nothing is deleted. */
  setFolderArchived = (id: string, archived: boolean) => this.mutate(s => {
    if (!s.folders.some(f => f.id === id)) throw new Error('폴더를 찾을 수 없습니다.');
    return { data: { ...s, folders: s.folders.map(f => {
      if (f.id !== id) return f;
      const { archivedAt: _previous, ...rest } = f;
      return archived ? { ...rest, archivedAt: Date.now() } : rest;
    }) }, result: undefined };
  });
  deleteFolder = (id: string, deleteContents = false) => this.mutate(s => {
    const ids = new Set(s.sets.filter(item => item.folderId === id).map(item => item.id));
    return { data: { ...s, folders: s.folders.filter(f => f.id !== id),
      sets: deleteContents ? s.sets.filter(item => !ids.has(item.id)) : s.sets.map(item => ids.has(item.id) ? { ...item, folderId: null, updatedAt: Date.now() } : item),
      cards: deleteContents ? s.cards.filter(c => !ids.has(c.setId)) : s.cards }, result: undefined };
  });
  reorderCards = (setId: string, ids: string[]) => this.mutate(s => {
    const own = s.cards.filter(card => card.setId === setId);
    const order = new Map(ids.map((id, index) => [id, index]));
    if (order.size !== ids.length || own.length !== ids.length || own.some(card => !order.has(card.id))) {
      throw new Error('카드 구성이 변경되었습니다. 순서 변경 화면을 다시 열어 주세요.');
    }
    return { data: { ...s,
      cards: s.cards.map(card => card.setId === setId ? { ...card, order: order.get(card.id)! } : card),
      sets: s.sets.map(item => item.id === setId ? { ...item, updatedAt: Date.now() } : item),
    }, result: undefined };
  });
  saveSet = (id: string | undefined, input: SetInput, items: CardInput[]) => this.mutate(s => {
    if (!input.title.trim()) throw new Error('세트 제목을 입력해 주세요.');
    if (id && !s.sets.some(item => item.id === id)) throw new Error('세트를 찾을 수 없습니다. 다른 기기에서 삭제되었을 수 있습니다.');
    if (input.folderId && !s.folders.some(f => f.id === input.folderId)) throw new Error('선택한 폴더가 삭제되었습니다. 다른 폴더를 선택해 주세요.');
    const valid = items.filter(hasContent);
    if (!valid.length) throw new Error('내용이 있는 카드를 하나 이상 추가해 주세요.');
    const setId = id || `set-${this.uuid()}`;
    const now = Date.now();
    const previous = s.sets.find(item => item.id === setId);
    const cardSet = { ...previous, ...input, id: setId, title: input.title.trim(), description: input.description?.trim(),
      userId: s.user?.uid, folderId: input.folderId || null, createdAt: previous?.createdAt ?? now, updatedAt: now };
    const existing = new Map(s.cards.filter(c => c.setId === setId).map(c => [c.id, c]));
    const used = new Set<string>();
    const cards = valid.map((c, order): Card => {
      const cardId = c.id && !c.id.startsWith('temp-') && existing.has(c.id) ? c.id : `card-${this.uuid()}`;
      if (used.has(cardId)) throw new Error('중복된 카드가 있습니다. 편집기를 다시 열어 주세요.');
      used.add(cardId);
      // Scores are not edited here: an existing card keeps its latest stored progress, a new card starts unrated.
      const { familiarity: _f, familiarityAt: _at, memory: _m, ...content } = c;
      const stored = existing.get(cardId);
      return { ...content, id: cardId, setId, userId: s.user?.uid, order,
        contentVersion: stored?.contentVersion,
        ...(stored?.familiarity !== undefined && { familiarity: stored.familiarity }),
        ...(stored?.familiarityAt !== undefined && { familiarityAt: stored.familiarityAt }),
        ...(stored?.memory !== undefined && { memory: stored.memory }),
        backImageUrl: c.backImageUrl || c.imageUrl, imageUrl: c.backImageUrl || c.imageUrl };
    });
    return { data: { ...s, sets: previous ? s.sets.map(item => item.id === setId ? cardSet : item) : [cardSet, ...s.sets],
      cards: [...s.cards.filter(c => c.setId !== setId), ...cards] }, result: setId };
  });
  deleteSet = (id: string) => this.mutate(s => ({ data: { ...s, sets: s.sets.filter(item => item.id !== id), cards: s.cards.filter(c => c.setId !== id) }, result: undefined }));
  updateSetInfo = (id: string, input: SetInput) => this.mutate(s => {
    if (!input.title.trim()) throw new Error('세트 제목을 입력해 주세요.');
    if (!s.sets.some(item => item.id === id)) throw new Error('세트를 찾을 수 없습니다. 다른 기기에서 삭제되었을 수 있습니다.');
    if (input.folderId && !s.folders.some(f => f.id === input.folderId)) throw new Error('선택한 폴더가 삭제되었습니다. 다른 폴더를 선택해 주세요.');
    return { data: { ...s, sets: s.sets.map(item => item.id === id ? { ...item, title: input.title.trim(),
      description: input.description?.trim(), folderId: input.folderId || null, updatedAt: Date.now() } : item) }, result: undefined };
  });
  moveSet = (id: string, folderId: string | null) => this.mutate(s => {
    if (folderId && !s.folders.some(f => f.id === folderId)) throw new Error('폴더를 찾을 수 없습니다.');
    return { data: { ...s, sets: s.sets.map(item => item.id === id ? { ...item, folderId, updatedAt: Date.now() } : item) }, result: undefined };
  });
  updateCard = (id: string, input: Partial<CardInput>, base?: Pick<Card, 'contentVersion'>) => this.mutate(s => {
    const card = s.cards.find(c => c.id === id);
    if (!card) throw new Error('카드를 찾을 수 없습니다.');
    if (base && base.contentVersion !== card.contentVersion) {
      throw new Error('카드가 다른 곳에서 변경되었습니다. 최신 카드를 다시 열어 주세요.');
    }
    const { id: _ignored, ...updates } = input;
    const next = { ...card, ...updates, contentVersion: card.contentVersion };
    if (!hasContent(next)) throw new Error('앞면 또는 뒷면에 내용을 입력해 주세요.');
    return { data: { ...s, cards: s.cards.map(c => c.id === id ? next : c),
      sets: s.sets.map(item => item.id === card.setId ? { ...item, updatedAt: Date.now() } : item) }, result: undefined };
  }, Object.keys(input).length > 0 && Object.keys(input).every(isProgressField) ? 'progress' : undefined);
  deleteCard = (id: string) => this.mutate(s => {
    const card = s.cards.find(c => c.id === id);
    return { data: { ...s, cards: s.cards.filter(c => c.id !== id),
      sets: s.sets.map(item => item.id === card?.setId ? { ...item, updatedAt: Date.now() } : item) }, result: undefined };
  });
  /**
   * Applies one quiz answer to the card's FSRS memory. familiarity/familiarityAt stay as they are:
   * they only give a card with no memory its starting point. A card deleted elsewhere (for example
   * during a quiz) is skipped without a write.
   */
  recordReview = (id: string, event: FamiliarityEvent): Promise<void> => {
    if (!this.state.cards.some(c => c.id === id)) return Promise.resolve();
    const now = Date.now();
    return this.mutate(s => s.cards.some(c => c.id === id) ? { data: { ...s, cards: s.cards.map(c => c.id === id ? { ...c,
      memory: reviewMemory(effectiveMemory(c), gradeOf(event), now) } : c) }, result: undefined }
      : { data: s, result: undefined }, 'progress');
  };
  /** Clears every score and memory in the set, so a reset card cannot reload as 75. */
  resetProgress = (id: string) => this.mutate(s => ({ data: { ...s, cards: s.cards.map(c => {
    if (c.setId !== id) return c;
    const { familiarity: _f, familiarityAt: _at, memory: _m, ...rest } = c;
    return rest;
  }) }, result: undefined }), 'progress');
  setPreferences = (update: Partial<Preferences>) => {
    const session = this.state.session;
    return this.serial(async () => {
      if (!this.state.ready || session !== this.state.session) return;
      const next = { ...snapshotOf(this.state), preferences: { ...this.state.preferences, ...update } };
      await this.persist(next, this.state.user?.uid);
      this.publish({ preferences: next.preferences });
    });
  };
  draftKey = (setId?: string, folderId?: string) => `${accountKey(this.state.user?.uid)}:draft:${setId || `new:${folderId || 'root'}`}`;
  readDraft = async (key: string): Promise<Draft | null> => { const raw = await this.storage.getItem(key); return raw ? JSON.parse(raw) : null; };
  writeDraft = (key: string, draft: Draft) => this.serial(() => this.storage.setItem(key, JSON.stringify(draft)));
  removeDraft = (key: string) => this.serial(() => this.storage.removeItem(key));

  sync = (pull = true): Promise<void> => {
    this.pullRequested ||= pull;
    if (this.running) return this.running;
    clearTimeout(this.deleteRetry);
    this.deleteRetry = undefined;
    if (!this.canSync()) { if (this.state.status !== 'error') this.publish({ status: 'offline' }); return Promise.resolve(); }
    const { session, user } = this.state;
    const uid = user!.uid;
    const active = () => session === this.state.session && uid === this.state.user?.uid;
    // Retry an absent, possibly created document on later syncs without blocking this one.
    const deferredDeletes = new Map<string, number>();
    const isDeferred = ([key, operation]: [string, Operation]) => deferredDeletes.get(key) === operation.revision;
    this.running = Promise.resolve().then(async () => {
      let didSync = false;
      let hadConflict = false;
      let pulling = false;
      try {
        // A previous timeout may still be recording its confirmed revisions.
        await this.transport.waitForWrites?.();
        while (active() && this.canSync()) {
          const snapshot = snapshotOf(this.state);
          let sent = deferredDeletes.size ? { ...snapshot,
            outbox: Object.fromEntries(Object.entries(snapshot.outbox).filter(entry => !isDeferred(entry))),
          } : snapshot;
          const pending = Object.keys(sent.outbox).length > 0;
          if (!pending && !this.pullRequested) break;
          if (this.state.status !== 'syncing') this.publish({ status: 'syncing', error: null });
          if (pending) {
            if (Object.values(sent.outbox).some(operation => operation.writeState === 'unsent')) {
              const prepared = await this.serial(async () => {
                if (!active() || !this.canSync() || snapshot.revision !== this.state.revision) return null;
                const latest = snapshotOf(this.state);
                const outbox = { ...latest.outbox };
                const sending = { ...sent.outbox };
                for (const [key, operation] of Object.entries(sent.outbox)) {
                  if (operation.writeState === 'unsent') {
                    sending[key] = outbox[key] = { ...operation, writeState: 'attempted' };
                  }
                }
                await this.persist({ ...latest, outbox }, uid);
                if (active()) this.publish({ outbox });
                return { ...sent, outbox: sending };
              });
              if (!prepared || !active()) continue;
              sent = prepared;
            }
            let recorded = false;
            const record: RecordSyncWrites = results => this.serial(async () => {
              recorded = true;
              const raw = await this.storage.getItem(accountKey(uid));
              const next: Snapshot = raw
                ? parseSnapshot(raw)
                : (this.state.ready && this.state.user?.uid === uid ? snapshotOf(this.state) : emptySnapshot());
              const outbox = { ...next.outbox };
              let cards = next.cards;
              const baseConflicts = next.cardConflicts || {};
              let cardConflicts = baseConflicts;
              for (const result of results) {
                const { key, outcome } = result;
                const operation = sent.outbox[key];
                const current = outbox[key];
                if (!operation || !current) continue;
                if (outcome === 'not-sent') {
                  if (snapshot.outbox[key]?.writeState === 'unsent' && current.writeState === 'attempted') {
                    if (current.deleted) delete outbox[key];
                    else outbox[key] = { ...current, writeState: 'unsent' };
                  }
                  continue;
                }
                if (outcome === 'missing' && operation.deleted && operation.writeState !== 'existing') {
                  deferredDeletes.set(key, operation.revision);
                  continue;
                }
                if (operation.kind === 'cards' && !operation.deleted && !current.deleted) {
                  const card = cards.find(card => card.id === operation.id);
                  const base = sent.cards.find(card => card.id === operation.id)?.contentVersion;
                  if (card?.contentVersion !== base &&
                      (outcome === 'conflict' || outcome === 'missing' ||
                        (outcome === 'written' && result.contentVersion))) continue;
                  if (outcome === 'conflict') {
                    if (current.revision !== operation.revision || !card) continue;
                    cardConflicts = { ...cardConflicts, [card.id]: card };
                    cards = cards.map(item => item === card ? result.serverCard : item);
                  }
                  if (outcome === 'written' && result.contentVersion) {
                    cards = cards.map(item => item === card ? { ...item, contentVersion: result.contentVersion } : item);
                  }
                }
                if (outcome === 'missing' && !operation.deleted && !current.deleted && operation.kind === 'cards') {
                  if (
                    decideMissingCardSync({
                      sameRevision: current.revision === operation.revision,
                      currentLearnedOnly: Boolean(current.learnedOnly),
                    }) === 'remove'
                  ) {
                    cards = cards.filter(card => card.id !== operation.id);
                  } else {
                    const id = `card-${this.uuid()}`;
                    const original = cards.find(card => card.id === operation.id);
                    cards = cards.map(card => card.id === operation.id ? { ...card, id, contentVersion: undefined } : card);
                    // The copy is a new document: it carries the local score.
                    outbox[`cards:${id}`] = { ...current, id, contentRevision: current.revision, writeState: 'unsent',
                      ...(original && hasScore(original) ? { progressChanged: true as const } : {}) };
                  }
                  delete outbox[key];
                } else if (current.revision === operation.revision) delete outbox[key];
                else if (
                  outcome === 'written' &&
                  operation.kind === 'cards' &&
                  !operation.deleted &&
                  !current.deleted &&
                  shouldPromoteCardToLearnedOnly({
                    sameRevision: false,
                    sentLearnedOnly: Boolean(operation.learnedOnly),
                    currentLearnedOnly: Boolean(current.learnedOnly),
                    sentRevision: operation.revision,
                    sentContentRevision: operation.contentRevision,
                    currentRevision: current.revision,
                    currentContentRevision: current.contentRevision,
                  })
                ) {
                  const { contentRevision: _cleared, ...rest } = current;
                  outbox[key] = { ...rest, learnedOnly: true,
                    ...(current.writeState === 'attempted' ? { writeState: 'existing' as const } : {}) };
                } else if (current.writeState === 'attempted' && !operation.deleted) {
                  outbox[key] = { ...current, writeState: 'existing' };
                }
                const queued = outbox[key];
                if (outcome === 'written' && queued?.progressChanged && (operation.progressChanged || operation.learnedOnly)) {
                  // The confirmed write carried the score. Unless it changed since, the server has it.
                  const card = cards.find(item => item.id === operation.id);
                  const sentCard = sent.cards.find(item => item.id === operation.id);
                  if (card && sentCard && sameProgress(card, sentCard)) {
                    const { progressChanged: _sent, ...rest } = queued;
                    outbox[key] = rest;
                  }
                }
              }
              await this.persist({ ...next, cards, outbox, cardConflicts }, uid);
              if (active()) hadConflict ||= cardConflicts !== baseConflicts;
              if (this.state.ready && this.state.user?.uid === uid) {
                this.publish({ cards, outbox, cardConflicts,
                  ...(active() && hadConflict && this.state.status === 'error' && { error: conflictMessage }) });
              }
            });
            const missing = await this.transport.push(uid, sent, active, image => this.serial(async () => {
              if (!active() || !this.state.ready) throw new Error('계정이 변경되었습니다.');
              const next = snapshotOf(this.state);
              const source = sent.cards.find(card => card.id === image.cardId);
              // Restrict replacement to fields present in the sent card. Merge into latest values.
              const cards = next.cards.map(card => {
                if (card.id !== image.cardId || !source) return card;
                return mergeCardImage(card, source, image.original, image.url);
              });
              const imageCache = { ...next.imageCache, [image.url]: image.original };
              await this.persist({ ...next, cards, imageCache }, uid);
              if (active()) this.publish({ cards, imageCache });
            }), record);
            if (!recorded) {
              const absent = new Set(missing ?? []);
              await record(Object.keys(sent.outbox).map(key => ({ key, outcome: absent.has(key) ? 'missing' : 'written' })));
            }
            if (!active()) break;
            didSync = true;
            continue;
          }
          this.pullRequested = false;
          pulling = true;
          const cloud = await this.transport.pull(uid);
          await this.serial(async () => {
            if (!active()) return;
            if (deferredDeletes.size) {
              for (const kind of kinds) {
                for (const item of cloud[kind]) deferredDeletes.delete(`${kind}:${item.id}`);
              }
            }
            if (!this.canSync() || this.state.revision !== sent.revision ||
                Object.entries(this.state.outbox).some(entry => !isDeferred(entry))) {
              this.pullRequested = true;
              return;
            }
            const next = { ...snapshotOf(this.state), ...cloud };
            await this.persist(next, uid);
            if (active()) {
              this.publish(cloud);
              didSync = true;
            }
          });
          pulling = false;
        }
        if (active()) {
          if (!this.canSync()) this.publish({ status: 'offline' });
          else if (hadConflict) this.publish({ status: 'error', error: conflictMessage });
          else if (deferredDeletes.size) this.publish({ status: 'pending' });
          else if (didSync) this.publish({ status: 'synced', lastSyncedAt: Date.now() });
        }
      } catch (error) {
        if (active()) {
          this.pullRequested ||= pulling;
          this.publish({ status: this.state.online ? 'error' : 'offline', error: message(error) });
        }
      }
    }).finally(() => {
      this.running = null;
      if (!active()) {
        this.deleteRetryDelay = deleteRetryInterval;
        if (this.canSync()) void this.sync();
      } else if (this.canSync() && this.state.status !== 'error') {
        if (this.pullRequested || Object.entries(this.state.outbox).some(entry => !isDeferred(entry))) {
          void this.sync(false);
        } else if (deferredDeletes.size) {
          // After bounded retries, keep the delete durable for the next normal sync.
          if (this.deleteRetryDelay <= maxDeleteRetryInterval) {
            this.deleteRetry = setTimeout(() => { if (active()) void this.sync(false); }, this.deleteRetryDelay);
            this.deleteRetryDelay *= 2;
          }
        } else this.deleteRetryDelay = deleteRetryInterval;
      }
    });
    return this.running;
  };
}
