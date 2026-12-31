import { PICK_BLOCKS, type FolderPicks, type PickBlock, type PickStamp, type TodayPicks } from './today.ts';

/**
 * Merges the lists two devices hold. The order of merging never matters and merging twice changes nothing, so every
 * device ends up with the same list however often and in whatever order they sync.
 */

const blockNames = Object.keys(PICK_BLOCKS) as PickBlock[];

/** Everything that decides between two devices' versions of a block. */
interface BlockVersion {
  stamp: PickStamp;
  isEmpty: boolean;
  /** The cards and the setting they were picked with, for a tie. */
  content: string;
}

function versionOf(folder: FolderPicks, block: PickBlock): BlockVersion {
  const ids = PICK_BLOCKS[block].map((kind) => folder.bundles[kind] ?? []);
  const amount = block === 'new' ? folder.newPerDay : block === 'review' ? folder.reviewPerDay : 0;
  return {
    stamp: folder.pickStamps?.[block] ?? { rev: 0, at: 0 },
    isEmpty: ids.every((list) => list.length === 0),
    content: JSON.stringify([ids, amount]),
  };
}

/** Below 0 when `a` counts, above 0 when `b` does, 0 when they are the same. */
function compareVersions(a: BlockVersion, b: BlockVersion): number {
  // Picked again on purpose, for a changed setting or for more cards.
  if (a.stamp.rev !== b.stamp.rev) return b.stamp.rev - a.stamp.rev;
  if (a.isEmpty !== b.isEmpty) return a.isEmpty ? 1 : -1;
  // The first made.
  if (a.stamp.at !== b.stamp.at) return a.stamp.at - b.stamp.at;
  return a.content < b.content ? -1 : a.content > b.content ? 1 : 0;
}

function mergeFolder(a: FolderPicks, b: FolderPicks): FolderPicks {
  const merged: FolderPicks = { newPerDay: 0, reviewPerDay: 0, bundles: {}, done: [] };
  for (const block of blockNames) {
    const order = compareVersions(versionOf(a, block), versionOf(b, block));
    const winner = order <= 0 ? a : b;
    // The same cards on both sides: finished on one device is finished.
    const holders = order === 0 ? [a, b] : [winner];
    for (const kind of PICK_BLOCKS[block]) {
      const ids = winner.bundles[kind];
      if (ids) merged.bundles[kind] = ids;
      if (holders.some((folder) => folder.done.includes(kind))) merged.done.push(kind);
    }
    const stamp = winner.pickStamps?.[block];
    if (stamp) merged.pickStamps = { ...merged.pickStamps, [block]: stamp };
    if (block === 'new') merged.newPerDay = winner.newPerDay;
    if (block === 'review') merged.reviewPerDay = winner.reviewPerDay;
  }
  return merged;
}

function mergeSameDay(a: TodayPicks, b: TodayPicks): TodayPicks {
  const folders = { ...a.folders };
  for (const [key, folder] of Object.entries(b.folders)) folders[key] = folders[key] ? mergeFolder(folders[key], folder) : folder;
  const results = { ...a.results };
  // Answered on both devices before they synced: one wrong answer keeps the card among the wrong ones.
  for (const [id, right] of Object.entries(b.results ?? {})) results[id] = right && results[id] !== false;
  return { day: a.day, folders, ...(Object.keys(results).length > 0 && { results }) };
}

/**
 * The list kept on this device with another one merged in; of two days, the later one's list.
 * Returns `kept` itself when nothing changes, so callers can skip saving.
 */
export function mergeTodayPicks(kept: TodayPicks | undefined, other: TodayPicks): TodayPicks {
  if (!kept) return other;
  if (kept.day !== other.day) return kept.day > other.day ? kept : other;
  const merged = mergeSameDay(kept, other);
  return sameTodayPicks(kept, merged) ? kept : merged;
}

/** True when both hold the same JSON value. Key order and undefined fields do not count. */
export const sameValue = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const definedKeys = (value: object) => Object.keys(value).filter((key) => (value as Record<string, unknown>)[key] !== undefined);
  const keys = definedKeys(a);
  return keys.length === definedKeys(b).length &&
    keys.every((key) => sameValue((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
};
/** True when both hold the same list and results, whatever the order of their keys. */
export const sameTodayPicks = (a: TodayPicks | undefined, b: TodayPicks | undefined): boolean => sameValue(a, b);
