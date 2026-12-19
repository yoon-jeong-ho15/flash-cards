import { memoryFromStored } from './memory.ts';
import type { Card, CardMemory } from './models.ts';

/** Score given to a legacy `learned: true` card that has no score. */
export const LEGACY_LEARNED_FAMILIARITY = 75;

/** Reads stored progress, falling back to the legacy `learned` flag. Invalid values are dropped. */
export function familiarityFromLegacy(data: {
  familiarity?: unknown;
  familiarityAt?: unknown;
  learned?: unknown;
}): Pick<Card, 'familiarity' | 'familiarityAt'> {
  const out: Pick<Card, 'familiarity' | 'familiarityAt'> = {};
  const f = data.familiarity;
  if (typeof f === 'number' && Number.isInteger(f) && f >= 0 && f <= 100) out.familiarity = f;
  const at = data.familiarityAt;
  if (typeof at === 'number' && Number.isInteger(at)) out.familiarityAt = at;
  if (out.familiarity === undefined && out.familiarityAt === undefined && data.learned === true) {
    out.familiarity = LEGACY_LEARNED_FAMILIARITY;
  }
  return out;
}

/** A stored card's progress. A malformed memory is dropped, so the card reads from its legacy score or as new. */
export function progressFromStored(data: {
  familiarity?: unknown;
  familiarityAt?: unknown;
  learned?: unknown;
  memory?: unknown;
}): Pick<Card, 'familiarity' | 'familiarityAt' | 'memory'> {
  const memory = memoryFromStored(data.memory);
  return { ...familiarityFromLegacy(data), ...(memory && { memory }) };
}

/** A locally stored card with its progress checked and the legacy `learned` flag turned into a score. */
export function upgradeStoredCard(stored: Card & { learned?: boolean }): Card {
  const { familiarity, familiarityAt, learned, memory, ...card } = stored;
  return { ...card, ...progressFromStored({ familiarity, familiarityAt, learned, memory }) };
}

/** Card fields left out when comparing content: changing them is not an edit. */
export const PROGRESS_FIELDS = ['familiarity', 'familiarityAt', 'learned', 'memory'] as const;

const sameMemory = (a: CardMemory | undefined, b: CardMemory | undefined): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.stability === b.stability &&
    a.difficulty === b.difficulty &&
    a.due === b.due &&
    a.lastReview === b.lastReview &&
    a.reps === b.reps &&
    a.lapses === b.lapses);

/** True when both cards have the same score, score time and memory. */
export const sameProgress = (a: Card, b: Card): boolean =>
  a.familiarity === b.familiarity && a.familiarityAt === b.familiarityAt && sameMemory(a.memory, b.memory);

/** True when the card has a score, a score time or a memory; a new or reset card has none. */
export const hasProgress = (card: Pick<Card, 'familiarity' | 'familiarityAt' | 'memory'>): boolean =>
  card.familiarity !== undefined || card.familiarityAt !== undefined || card.memory !== undefined;

/**
 * The progress fields a cloud write sends for a card whose progress changed. `remove` makes the value that
 * deletes a field (Firestore's `deleteField`), so an unrated card never stores a null score.
 * - With a memory: only the memory. The server's legacy score stays as it is.
 * - Only a legacy score (a write queued before memories existed): the score, never touching a newer server memory.
 * - No progress at all (reset): every field is removed, the memory included.
 */
export function progressWriteFields(
  card: Pick<Card, 'familiarity' | 'familiarityAt' | 'memory'>,
  remove: () => unknown
): Partial<Record<(typeof PROGRESS_FIELDS)[number], unknown>> {
  if (card.memory) return { memory: card.memory };
  return {
    ...(!hasProgress(card) && { memory: remove() }),
    familiarity: card.familiarity ?? remove(),
    familiarityAt: card.familiarityAt ?? remove(),
    learned: remove(),
  };
}
