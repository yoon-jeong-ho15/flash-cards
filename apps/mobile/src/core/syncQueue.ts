import {
  decideMissingCardSync, hasProgress, PROGRESS_FIELDS, sameProgress, shouldPromoteCardToLearnedOnly, type SyncWriteResult,
} from '@flashcards/types';
import type { Card, Data, Kind, Operation, Snapshot } from './types';

type Outbox = Snapshot['outbox'];

export const kinds: Kind[] = ['folders', 'sets', 'cards'];
export const isProgressField = (key: string) => (PROGRESS_FIELDS as readonly string[]).includes(key);

const hasSameContent = (before: Card, after: Card) => (Object.keys({ ...before, ...after }) as (keyof Card)[])
  .every(key => isProgressField(key) || Object.is(before[key], after[key]));

/** What a card's operation carries: its content, its progress, or both. Null when the edit changed neither. */
function cardChanges(previous: Card | undefined, card: Card, queued: Operation | undefined, revision: number,
  cardChange?: 'progress'): Pick<Operation, 'learnedOnly' | 'contentRevision' | 'progressChanged'> | null {
  if (!previous) {
    return { contentRevision: revision, ...((queued?.progressChanged || hasProgress(card)) && { progressChanged: true }) };
  }
  const sameContent = hasSameContent(previous, card);
  const progressEdited = cardChange === 'progress' || !sameProgress(previous, card);
  if (sameContent && !progressEdited) return null;
  return {
    ...(!sameContent ? { contentRevision: revision }
      : !queued || queued.learnedOnly ? { learnedOnly: true }
      : { contentRevision: queued.contentRevision ?? queued.revision }),
    ...((queued?.progressChanged || progressEdited) && { progressChanged: true }),
  };
}

/** The outbox after an edit took the data from `before` to `after`. */
export function enqueueChanges(before: Data & Pick<Snapshot, 'outbox'>, after: Data, revision: number, cardChange?: 'progress'): Outbox {
  const outbox = { ...before.outbox };
  for (const kind of kinds) {
    if (after[kind] === before[kind]) continue;
    const old = new Map<string, unknown>(before[kind].map(item => [item.id, item]));
    const ids = new Set(after[kind].map(item => item.id));
    for (const item of after[kind]) {
      const previous = old.get(item.id);
      if (previous === item) continue;
      const key = `${kind}:${item.id}`;
      const queued = outbox[key];
      const changes = kind === 'cards' ? cardChanges(previous as Card | undefined, item as Card, queued, revision, cardChange) : {};
      if (!changes) continue;
      outbox[key] = { kind, id: item.id, revision, deleted: false,
        writeState: queued ? queued.writeState : previous ? 'existing' : 'unsent', ...changes };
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
  return outbox;
}

/** The outbox as it must be stored before sending: from then on, a creation may have reached the server. */
export const markCreationsAttempted = (outbox: Outbox): Outbox => Object.fromEntries(Object.entries(outbox).map(([key, operation]) =>
  [key, operation.writeState === 'unsent' ? { ...operation, writeState: 'attempted' } : operation]));

/** Leaves out deletes that wait for a later sync, unless they were queued again since. */
export const omitDeferredDeletes = (outbox: Outbox, deferred: ReadonlyMap<string, number>): Outbox => deferred.size
  ? Object.fromEntries(Object.entries(outbox).filter(([key, operation]) => deferred.get(key) !== operation.revision))
  : outbox;

/** What stays queued after the server answered `sent`, given that `current` may be newer. */
function remainingOperation(sent: Operation, current: Operation, outcome: SyncWriteResult['outcome']): Operation | undefined {
  if (current.revision === sent.revision) return undefined;
  const nowExisting = current.writeState === 'attempted' && !sent.deleted;
  const operation = nowExisting ? { ...current, writeState: 'existing' as const } : current;
  if (outcome === 'written' && sent.kind === 'cards' && !sent.deleted && !current.deleted && shouldPromoteCardToLearnedOnly({
    sameRevision: false,
    sentLearnedOnly: Boolean(sent.learnedOnly),
    currentLearnedOnly: Boolean(current.learnedOnly),
    sentRevision: sent.revision,
    sentContentRevision: sent.contentRevision,
    currentRevision: current.revision,
    currentContentRevision: current.contentRevision,
  })) {
    const { contentRevision: _cleared, ...rest } = operation;
    return { ...rest, learnedOnly: true };
  }
  return operation;
}

interface WriteResultOptions {
  /** Creations sent for the first time; if one was not sent after all, the server cannot have it. */
  firstSends: ReadonlySet<string>;
  newCardId: () => string;
}
interface AppliedResults extends Pick<Snapshot, 'cards' | 'outbox'> {
  cardConflicts: Record<string, Card>;
  hadConflict: boolean;
  /** Deletes to try again later, as [key, revision]: their document may still be created by an earlier attempt. */
  deferredDeletes: Array<[string, number]>;
}

/** Applies the server's answers for `sent` to the latest data, which may hold newer edits. */
export function applyWriteResults(latest: Snapshot, sent: Snapshot, results: SyncWriteResult[],
  { firstSends, newCardId }: WriteResultOptions): AppliedResults {
  const outbox = { ...latest.outbox };
  const deferredDeletes: AppliedResults['deferredDeletes'] = [];
  let cards = latest.cards;
  let cardConflicts = latest.cardConflicts || {};
  let hadConflict = false;

  /** Drops a card deleted elsewhere, or keeps edits made during the request as a new card. */
  const settleMissingCard = (key: string, operation: Operation, current: Operation) => {
    delete outbox[key];
    if (decideMissingCardSync({
      sameRevision: current.revision === operation.revision,
      currentLearnedOnly: Boolean(current.learnedOnly),
    }) === 'remove') {
      cards = cards.filter(card => card.id !== operation.id);
      return;
    }
    const id = newCardId();
    const original = cards.find(card => card.id === operation.id);
    cards = cards.map(card => card.id === operation.id ? { ...card, id, contentVersion: undefined } : card);
    // The copy is a new document: it carries the local score, and has none to clear.
    const { progressChanged: _cleared, ...edit } = current;
    outbox[`cards:${id}`] = { ...edit, id, contentRevision: current.revision, writeState: 'unsent',
      ...(original && hasProgress(original) && { progressChanged: true }) };
  };

  for (const result of results) {
    const { key, outcome } = result;
    const operation = sent.outbox[key];
    const current = outbox[key];
    if (!operation || !current) continue;
    if (outcome === 'not-sent') {
      if (!firstSends.has(key) || current.writeState !== 'attempted') continue;
      if (current.deleted) delete outbox[key];
      else outbox[key] = { ...current, writeState: 'unsent' };
      continue;
    }
    if (outcome === 'missing' && operation.deleted && operation.writeState !== 'existing') {
      deferredDeletes.push([key, operation.revision]);
      continue;
    }
    const sentCard = operation.kind === 'cards' ? sent.cards.find(card => card.id === operation.id) : undefined;
    if (operation.kind === 'cards' && !operation.deleted && !current.deleted) {
      const card = cards.find(card => card.id === operation.id);
      const newVersion = outcome === 'written' ? result.contentVersion : undefined;
      // The card moved to another version since it was sent, so this answer is about an old one.
      if (card?.contentVersion !== sentCard?.contentVersion && (outcome !== 'written' || newVersion)) continue;
      if (outcome === 'conflict') {
        if (current.revision !== operation.revision || !card) continue;
        hadConflict = true;
        cardConflicts = { ...cardConflicts, [card.id]: card };
        cards = cards.map(item => item === card ? result.serverCard : item);
      } else if (outcome === 'missing') {
        settleMissingCard(key, operation, current);
        continue;
      } else if (newVersion) {
        cards = cards.map(item => item === card ? { ...item, contentVersion: newVersion } : item);
      }
    }
    const remaining = remainingOperation(operation, current, outcome);
    if (!remaining) {
      delete outbox[key];
      continue;
    }
    outbox[key] = remaining;
    if (outcome === 'written' && remaining.progressChanged && (operation.progressChanged || operation.learnedOnly)) {
      // The confirmed write carried the score. Unless it changed since, the server has it.
      const card = cards.find(item => item.id === operation.id);
      if (card && sentCard && sameProgress(card, sentCard)) {
        const { progressChanged: _sent, ...rest } = remaining;
        outbox[key] = rest;
      }
    }
  }
  return { cards, outbox, cardConflicts, hadConflict, deferredDeletes };
}
