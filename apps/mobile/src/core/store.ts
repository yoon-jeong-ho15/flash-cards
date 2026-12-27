import { effectiveMemory, gradeOf, isTodayPicks, localDay, mergeStudyDays, mergeTodayPicks, recordStudyAnswer, recordTodayResult, reviewMemory, sameStudyDays, sameTodayPicks, studyLogFromStored, upgradeStoredCard, type QuizAnswer, type StudyLog, type SyncWriteResult, type TodayPicks } from '@flashcards/types';
import { accountKey, emptySnapshot, type Card, type CardInput, type Data, type SetInput, type Draft, type Folder,
  type ImageUpload, type Preferences, type Snapshot, type State, type Storage, type Transport, type UserProfile } from './types';
import { mergeCardImage, mapSources } from './imageSync';
import { hasContent } from './content';
import { applyWriteResults, enqueueChanges, isProgressField, kinds, markCreationsAttempted, omitDeferredDeletes } from './syncQueue';

const conflictMessage = '다른 탭 또는 기기에서 저장한 카드가 반영되었습니다. 충돌한 편집은 이 기기에 보관했습니다.';
const deleteRetryInterval = 5_000;
const maxDeleteRetryInterval = 300_000;
const message = (error: unknown) => error instanceof Error ? error.message : '저장 중 오류가 발생했습니다.';
/** The stored list, unless it was saved by a version that kept it in another shape. */
const todayOf = ({ today }: Preferences): TodayPicks | undefined => (isTodayPicks(today) ? today : undefined);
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
const readStoredCard = (stored: Card & { deckId?: string }): Card => upgradeStoredCard(withSetId(stored));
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

/** One pass of `sync`, for the account it started with. */
interface SyncRun {
  uid: string;
  /** False once the account changed; the pass then stops without touching the new account. */
  active: () => boolean;
  /** Deletes of an absent, possibly created document: later syncs retry them without blocking this one. */
  deferredDeletes: Map<string, number>;
  hadConflict: boolean;
  didSync: boolean;
  pulling: boolean;
}

/** Serialized durable mutations. No UI or network write is acknowledged before local persistence. */
export class FlashcardStore {
  private state: State = { ...emptySnapshot(), user: null, ready: false, online: true,
    status: 'offline', error: null, lastSyncedAt: null, session: 0 };
  private listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private running: Promise<void> | null = null;
  private pullRequested = false;
  /** Today's list as last offered to the cloud; a different one still has to go. */
  private offeredToday: TodayPicks | undefined;
  /** The study log as last offered to the cloud, likewise. */
  private offeredStudy: StudyLog | undefined;
  /** Set by a cloud read: other devices may have added to the log. */
  private studyCheckRequested = false;
  /** The run whose study log is on its way. */
  private studySender: SyncRun | undefined;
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
      this.offeredToday = undefined;
      this.offeredStudy = undefined;
      this.studyCheckRequested = false;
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
  private mutate<T>(change: (s: State) => { data: Data & { preferences?: Preferences }; result: T }, cardChange?: 'progress'): Promise<T> {
    const session = this.state.session;
    return this.serial(async () => {
      const before = this.state;
      if (!before.ready || session !== before.session) throw new Error('계정이 변경되었습니다. 다시 시도해 주세요.');
      const { data, result } = change(before);
      const revision = before.revision + 1;
      const outbox = enqueueChanges(before, data, revision, cardChange);
      const next: Snapshot = { folders: data.folders, sets: data.sets, cards: data.cards,
        imageCache: before.imageCache, cardConflicts: before.cardConflicts, revision, outbox, preferences: data.preferences ?? before.preferences };
      try { await this.persist(next, before.user?.uid); }
      catch (error) { this.publish({ error: '기기 저장에 실패했습니다. 저장 공간을 확인해 주세요.' }); throw error; }
      this.publish({ ...next, error: null });
      return result;
    }).then(result => { void this.sync(false); return result; });
  }
  saveFolder = (id: string | undefined, title: string, description: string, style: { color?: string | null; icon?: string | null } = {}, amounts: Pick<Folder, 'dailyNew' | 'dailyReview'> = {}) => this.mutate(s => {
    if (!title.trim()) throw new Error('폴더 제목을 입력해 주세요.');
    if (id && !s.folders.some(f => f.id === id)) throw new Error('폴더를 찾을 수 없습니다.');
    const folderId = id || `folder-${this.uuid()}`;
    return { data: { ...s, folders: id ? s.folders.map(f => f.id === id ? { ...f, title: title.trim(), description: description.trim(), color: style.color || undefined, icon: style.icon || undefined, ...amounts } : f) :
      [...s.folders, { id: folderId, title: title.trim(), description: description.trim(), color: style.color || undefined, icon: style.icon || undefined, ...amounts, createdAt: Date.now(), userId: s.user?.uid }] }, result: folderId };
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
  recordReview = (id: string, answer: QuizAnswer): Promise<void> => {
    if (!this.state.cards.some(c => c.id === id)) return Promise.resolve();
    const now = Date.now();
    return this.mutate(s => {
      const card = s.cards.find(c => c.id === id);
      if (!card) return { data: s, result: undefined };
      const memory = reviewMemory(effectiveMemory(card), gradeOf(answer), now);
      const today = todayOf(s.preferences);
      // Saved together with the card, so an answer costs one write and none is lost between two.
      const preferences: Preferences = { ...s.preferences,
        studyLog: recordStudyAnswer(studyLogFromStored(s.preferences.studyLog), answer, now, this.uuid),
        ...(today && { today: recordTodayResult(today, card, answer, now) }) };
      return { data: { ...s, cards: s.cards.map(c => c.id === id ? { ...c, memory } : c), preferences }, result: undefined };
    }, 'progress');
  };
  /** Clears every score and memory in the set, so a reset card cannot reload as 75. */
  resetProgress = (id: string) => this.mutate(s => ({ data: { ...s, cards: s.cards.map(c => {
    if (c.setId !== id) return c;
    const { familiarity: _f, familiarityAt: _at, memory: _m, ...rest } = c;
    return rest;
  }) }, result: undefined }), 'progress');
  /** Saves what `change` returns for the latest preferences; nothing is written when that is what they hold already. */
  private updatePreferences(change: (latest: Preferences) => Partial<Preferences>): Promise<void> {
    const session = this.state.session;
    return this.serial(async () => {
      if (!this.state.ready || session !== this.state.session) return;
      const latest = this.state.preferences;
      const preferences = { ...latest, ...change(latest) };
      if ((Object.keys(preferences) as (keyof Preferences)[]).every(key => preferences[key] === latest[key])) return;
      await this.persist({ ...snapshotOf(this.state), preferences }, this.state.user?.uid);
      this.publish({ preferences });
    });
  }
  setPreferences = (update: Partial<Omit<Preferences, 'today' | 'studyLog'>>) => this.updatePreferences(() => update);
  /** Saves today's list and shares it. */
  saveToday = (next: TodayPicks): Promise<void> => this.updatePreferences(latest => {
    const kept = todayOf(latest);
    // `next` may be based on an older list, so what arrived meanwhile is merged in. A list of another day is over.
    return { today: kept?.day === next.day ? mergeTodayPicks(kept, next) : next };
  }).then(() => { void this.sync(false); });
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
    const run: SyncRun = { uid, active, deferredDeletes: new Map(), hadConflict: false, didSync: false, pulling: false };
    this.running = Promise.resolve().then(() => this.runSync(run)).finally(() => {
      this.running = null;
      this.scheduleNextSync(run);
    });
    return this.running;
  };

  /** Sends the queue until it is empty, then reads the cloud if asked to. */
  private async runSync(run: SyncRun) {
    try {
      // A previous timeout may still be recording its confirmed revisions.
      await this.transport.waitForWrites?.();
      while (run.active() && this.canSync()) {
        const snapshot = snapshotOf(this.state);
        const outbox = omitDeferredDeletes(snapshot.outbox, run.deferredDeletes);
        const pending = Object.keys(outbox).length > 0;
        const todayChanged = snapshot.preferences.today !== this.offeredToday;
        if (!pending && !this.pullRequested && !todayChanged) break;
        // Before the cards: an answer known without its outcome could not be counted on another device.
        if (todayChanged || !pending) await this.syncToday(run);
        if (!pending && !this.pullRequested) continue;
        if (!run.active()) return;
        if (this.state.status !== 'syncing') this.publish({ status: 'syncing', error: null });
        if (pending) await this.pushChanges(run, { ...snapshot, outbox });
        else await this.pullCloud(run, snapshot.revision);
      }
      if (run.active()) {
        this.publishSyncOutcome(run);
        void this.sendStudyLog(run);
      }
    } catch (error) {
      if (run.active()) {
        this.pullRequested ||= run.pulling;
        this.publish({ status: this.state.online ? 'error' : 'offline', error: message(error) });
      }
    }
  }

  /** Shares today's list. A failure only leaves the list on this device until the next sync, so it is no sync error. */
  private async syncToday({ uid, active }: SyncRun) {
    const { preferences } = this.state;
    this.offeredToday = preferences.today;
    let shared: TodayPicks | undefined;
    try { shared = await this.transport.syncToday?.(uid, localDay(Date.now()), todayOf(preferences)); }
    catch (error) { console.warn('Failed to share today\'s list', error); }
    if (!shared || !active()) return;
    const fromCloud = shared;
    await this.updatePreferences(latest => ({ today: mergeTodayPicks(todayOf(latest), fromCloud) }));
    const { today } = this.state.preferences;
    if (sameTodayPicks(today, fromCloud)) this.offeredToday = today;
  }

  /** Sends the study log until it is up to date. Runs beside the card sync, so a slow answer holds up nothing else. */
  private async sendStudyLog(run: SyncRun) {
    // Its loop picks up what changes meanwhile. A sender of an earlier session only waits for its last answer.
    if (this.studySender?.active()) return;
    this.studySender = run;
    while (run.active() && this.canSync() && (this.studyCheckRequested || this.state.preferences.studyLog !== this.offeredStudy)) {
      await this.syncStudyLog(run);
    }
    if (this.studySender === run) this.studySender = undefined;
  }

  /** Shares the study log. Like today's list, a failure is no sync error: the next answer or cloud read tries again. */
  private async syncStudyLog({ uid, active }: SyncRun) {
    const { studyLog } = this.state.preferences;
    this.offeredStudy = studyLog;
    this.studyCheckRequested = false;
    try {
      const shared = await this.transport.syncStudyLog?.(uid, studyLogFromStored(studyLog)?.days ?? {});
      if (!shared || !active()) return;
      await this.updatePreferences(latest => {
        const log = studyLogFromStored(latest.studyLog);
        const kept = log?.days ?? {};
        const days = mergeStudyDays(kept, shared);
        return days === kept ? {} : { studyLog: { device: log?.device ?? this.uuid(), days } };
      });
      const latest = this.state.preferences.studyLog;
      if (active() && latest && sameStudyDays(studyLogFromStored(latest)?.days ?? {}, shared)) this.offeredStudy = latest;
    } catch (error) {
      console.warn('Failed to share the study log', error);
    }
  }

  private publishSyncOutcome({ hadConflict, deferredDeletes, didSync }: SyncRun) {
    if (!this.canSync()) this.publish({ status: 'offline' });
    else if (hadConflict) this.publish({ status: 'error', error: conflictMessage });
    else if (deferredDeletes.size) this.publish({ status: 'pending' });
    else if (didSync) this.publish({ status: 'synced', lastSyncedAt: Date.now() });
  }

  private scheduleNextSync({ active, deferredDeletes }: SyncRun) {
    if (!active()) {
      this.deleteRetryDelay = deleteRetryInterval;
      if (this.canSync()) void this.sync();
      return;
    }
    if (!this.canSync() || this.state.status === 'error') return;
    if (this.pullRequested || this.state.preferences.today !== this.offeredToday ||
        Object.keys(omitDeferredDeletes(this.state.outbox, deferredDeletes)).length) {
      void this.sync(false);
    } else if (!deferredDeletes.size) {
      this.deleteRetryDelay = deleteRetryInterval;
    } else if (this.deleteRetryDelay <= maxDeleteRetryInterval) {
      // After bounded retries, keep the delete durable for the next normal sync.
      this.deleteRetry = setTimeout(() => { if (active()) void this.sync(false); }, this.deleteRetryDelay);
      this.deleteRetryDelay *= 2;
    }
  }

  private async pushChanges(run: SyncRun, queued: Snapshot) {
    const firstSends = new Set(Object.keys(queued.outbox).filter(key => queued.outbox[key].writeState === 'unsent'));
    if (firstSends.size && !await this.storeAttempts(run, queued)) return;
    if (!run.active()) return;
    const sent: Snapshot = { ...queued, outbox: markCreationsAttempted(queued.outbox) };
    let recorded = false;
    const record = (results: SyncWriteResult[]) => {
      recorded = true;
      return this.recordResults(run, sent, firstSends, results);
    };
    const missing = await this.transport.push(run.uid, sent, run.active, image => this.storeUploadedImage(run, sent, image), record);
    if (!recorded) {
      const absent = new Set(missing ?? []);
      await record(Object.keys(sent.outbox).map(key => ({ key, outcome: absent.has(key) ? 'missing' : 'written' })));
    }
    if (run.active()) run.didSync = true;
  }

  /** Stores that the queued creations are about to be sent. False when the queue changed first and must be read again. */
  private storeAttempts({ uid, active }: SyncRun, queued: Snapshot): Promise<boolean> {
    return this.serial(async () => {
      if (!active() || !this.canSync() || queued.revision !== this.state.revision) return false;
      const latest = snapshotOf(this.state);
      // The revision is unchanged, so every creation in the outbox is one of `queued`.
      const outbox = markCreationsAttempted(latest.outbox);
      await this.persist({ ...latest, outbox }, uid);
      if (active()) this.publish({ outbox });
      return true;
    });
  }

  /** Applies write results to the account they belong to, also after the user switched to another one. */
  private recordResults(run: SyncRun, sent: Snapshot, firstSends: ReadonlySet<string>, results: SyncWriteResult[]): Promise<void> {
    const { uid, active } = run;
    const isCurrentAccount = () => this.state.ready && this.state.user?.uid === uid;
    return this.serial(async () => {
      const raw = await this.storage.getItem(accountKey(uid));
      const latest = raw ? parseSnapshot(raw) : isCurrentAccount() ? snapshotOf(this.state) : emptySnapshot();
      const { cards, outbox, cardConflicts, hadConflict, deferredDeletes } =
        applyWriteResults(latest, sent, results, { firstSends, newCardId: () => `card-${this.uuid()}` });
      for (const [key, revision] of deferredDeletes) run.deferredDeletes.set(key, revision);
      await this.persist({ ...latest, cards, outbox, cardConflicts }, uid);
      if (active()) run.hadConflict ||= hadConflict;
      if (isCurrentAccount()) {
        this.publish({ cards, outbox, cardConflicts,
          ...(active() && run.hadConflict && this.state.status === 'error' && { error: conflictMessage }) });
      }
    });
  }

  private storeUploadedImage({ uid, active }: SyncRun, sent: Snapshot, image: ImageUpload): Promise<void> {
    return this.serial(async () => {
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
    });
  }

  /** Replaces the data with the cloud's, unless something changed here since `revision`. */
  private async pullCloud(run: SyncRun, revision: number) {
    const { uid, active, deferredDeletes } = run;
    this.pullRequested = false;
    run.pulling = true;
    const cloud = await this.transport.pull(uid);
    if (active()) this.studyCheckRequested = true;
    await this.serial(async () => {
      if (!active()) return;
      // A deferred delete whose document turned up after all can be sent now.
      for (const kind of kinds) for (const item of cloud[kind]) deferredDeletes.delete(`${kind}:${item.id}`);
      if (!this.canSync() || this.state.revision !== revision ||
          Object.keys(omitDeferredDeletes(this.state.outbox, deferredDeletes)).length) {
        this.pullRequested = true;
        return;
      }
      const next = { ...snapshotOf(this.state), ...cloud };
      await this.persist(next, uid);
      if (active()) {
        this.publish(cloud);
        run.didSync = true;
      }
    });
    run.pulling = false;
  }
}
