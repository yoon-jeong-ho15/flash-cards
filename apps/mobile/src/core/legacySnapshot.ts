import { upgradeStoredCard } from '@flashcards/types';
import { externalizeCard, localImageName } from './localImages';
import { kinds } from './syncQueue';
import type { Card, Preferences, Snapshot } from './types';

export const unreadable = '기기에 저장된 데이터를 읽을 수 없습니다. 저장소를 확인한 뒤 다시 시도해 주세요.';
type LegacyPreferences = Preferences & { lastStudiedDeckId?: string; deckSort?: Preferences['setSort']; folderDeckSort?: Preferences['folderSetSort'] };
type LegacySnapshot = Omit<Partial<Snapshot>, 'preferences'> & { decks?: Snapshot['sets']; preferences?: LegacyPreferences };
const withSetId = (card: Card & { deckId?: string }): Card => {
  if (!('deckId' in card)) return card;
  const { deckId, ...rest } = card;
  return { ...rest, setId: rest.setId ?? deckId ?? '' };
};
export const readStoredCard = (stored: Card & { deckId?: string }): Card => upgradeStoredCard(withSetId(stored));
/** Reads a stored snapshot, upgrading data saved before decks were renamed to sets. */
export function parseSnapshot(raw: string): Snapshot & { imageCache?: Record<string, string> } {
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

/** Old data may hold an id twice; rows cannot. */
const lastOfEachId = <T extends { id: string }>(items: T[]) => [...new Map(items.map(item => [item.id, item])).values()];

/** Saves the pictures as files and turns imageCache into imageNames. The outbox and revision stay as they are. */
export async function convertSnapshot(old: ReturnType<typeof parseSnapshot>, save: (dataUrl: string) => Promise<string | null>): Promise<Snapshot> {
  const cached = Object.entries(old.imageCache ?? {});
  if (!kinds.every(kind => old[kind].every(item => typeof item?.id === 'string')) || !cached.every(([, data]) => typeof data === 'string')) {
    throw new Error(unreadable);
  }
  const cards: Card[] = [];
  for (const card of lastOfEachId(old.cards)) cards.push(await externalizeCard(card, save));
  const cardConflicts: Record<string, Card> = {};
  for (const [id, card] of Object.entries(old.cardConflicts ?? {})) cardConflicts[id] = await externalizeCard(card, save);
  const imageNames: Record<string, string> = {};
  for (const [url, data] of cached) {
    const ref = await save(data);
    const name = ref && localImageName(ref);
    // Without a file the picture is still at its remote address.
    if (name) imageNames[url] = name;
  }
  return {
    folders: lastOfEachId(old.folders), sets: lastOfEachId(old.sets), cards, imageNames, cardConflicts,
    revision: old.revision, outbox: old.outbox, preferences: old.preferences,
  };
}
