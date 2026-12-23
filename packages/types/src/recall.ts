import { effectiveMemory, recallProbability } from './memory.ts';
import type { Card } from './models.ts';

export type RecallLevel = 'new' | 'forgetting' | 'fading' | 'remembered';

/** Color role of a recall level: red forgetting, yellow fading, green remembered, neutral new. */
export type RecallTone = 'neutral' | 'red' | 'yellow' | 'green';

export const RECALL_LEVEL_LABEL: Record<RecallLevel, string> = {
  new: '새 카드',
  forgetting: '잊어 가는 중',
  fading: '흐려지는 중',
  remembered: '잘 기억함',
};

export const RECALL_REMEMBERED = 0.9;
export const RECALL_FADING = 0.75;

export type MemoryCard = Pick<Card, 'memory' | 'familiarity' | 'familiarityAt'>;

/** Recall chance (0-1) of a card at `now`, legacy scores included; undefined for a new card. */
export function recallOf(card: MemoryCard, now: number): number | undefined {
  return recallProbability(effectiveMemory(card), now);
}

/** Recall chance as a rounded whole percent. */
export function recallPercent(card: MemoryCard, now: number): number | undefined {
  const r = recallOf(card, now);
  return r === undefined ? undefined : Math.round(r * 100);
}

function levelOfRecall(r: number | undefined): RecallLevel {
  if (r === undefined) return 'new';
  if (r >= RECALL_REMEMBERED) return 'remembered';
  if (r >= RECALL_FADING) return 'fading';
  return 'forgetting';
}

/** Display level of a set's average recall (0-100, unrounded); undefined means no rated cards. */
export function recallLevelOfAverage(average: number | undefined): RecallLevel {
  return levelOfRecall(average === undefined ? undefined : average / 100);
}

/** Display level from the unrounded recall chance. */
export function recallLevel(card: MemoryCard, now: number): RecallLevel {
  return levelOfRecall(recallOf(card, now));
}

export function recallTone(level: RecallLevel): RecallTone {
  if (level === 'forgetting') return 'red';
  if (level === 'fading') return 'yellow';
  if (level === 'remembered') return 'green';
  return 'neutral';
}

/** The level filters offered for sets and cards. */
export type RecallFilter = Exclude<RecallLevel, 'new'>;

const RECALL_FILTERS: RecallFilter[] = ['forgetting', 'fading', 'remembered'];
/** Filter values with their labels, in display order. */
export const RECALL_FILTER_OPTIONS = RECALL_FILTERS.map((level): [RecallFilter, string] => [level, RECALL_LEVEL_LABEL[level]]);

export function cardMatchesRecall(card: MemoryCard, filter: RecallFilter, now: number): boolean {
  return recallLevel(card, now) === filter;
}

/** True when the set's average recall is in the level; empty and all-new sets match nothing. */
export function setMatchesRecall(cards: MemoryCard[], filter: RecallFilter, now: number): boolean {
  const { average } = recallTally(cards, now);
  return average !== undefined && recallLevelOfAverage(average) === filter;
}

/** Cards not at the remembered level, new ones included. */
export function notRememberedCount(cards: MemoryCard[], now: number): number {
  return cards.filter((card) => recallLevel(card, now) !== 'remembered').length;
}

/** "Not remembered only" only changes anything when the set has both kinds of cards. */
export function canStudyNotRememberedOnly(cards: MemoryCard[], now: number): boolean {
  const n = notRememberedCount(cards, now);
  return n > 0 && n < cards.length;
}

/** `average` is 0-100, unrounded, over cards with memory only; undefined when there are none. */
export interface RecallTally {
  total: number;
  newCount: number;
  remembered: number;
  average: number | undefined;
}

/** Set-level recall text: `기억 확률 N%`, then `새 카드 N장` when there are new cards; empty for an empty set. */
export function recallSummary(tally: RecallTally): string {
  const parts: string[] = [];
  if (tally.average !== undefined) parts.push(`기억 확률 ${Math.round(tally.average)}%`);
  if (tally.newCount > 0) parts.push(`${RECALL_LEVEL_LABEL.new} ${tally.newCount}장`);
  return parts.join(' · ');
}

export const EMPTY_RECALL_TALLY: RecallTally = { total: 0, newCount: 0, remembered: 0, average: undefined };

export function recallTally(cards: MemoryCard[], now: number): RecallTally {
  let newCount = 0;
  let remembered = 0;
  let sum = 0;
  let rated = 0;
  for (const card of cards) {
    const r = recallOf(card, now);
    if (r === undefined) {
      newCount++;
      continue;
    }
    rated++;
    sum += r * 100;
    if (r >= RECALL_REMEMBERED) remembered++;
  }
  return { total: cards.length, newCount, remembered, average: rated ? sum / rated : undefined };
}

/** Tallies cards by set id; a set with no cards has no entry (use EMPTY_RECALL_TALLY). */
export function tallyRecallBySet(cards: (MemoryCard & Pick<Card, 'setId'>)[], now: number): Map<string, RecallTally> {
  const groups = new Map<string, MemoryCard[]>();
  for (const card of cards) {
    const group = groups.get(card.setId);
    if (group) group.push(card);
    else groups.set(card.setId, [card]);
  }
  const result = new Map<string, RecallTally>();
  for (const [id, group] of groups) result.set(id, recallTally(group, now));
  return result;
}
