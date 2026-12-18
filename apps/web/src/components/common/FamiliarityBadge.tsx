import React from 'react';
import {
  RECALL_LEVEL_LABEL,
  recallLevelOfAverage,
  type RecallTally,
  recallLevel,
  recallPercent,
  recallTone,
  type FamiliarityTone,
  type MemoryCard,
  type RecallLevel,
} from '@flashcards/types';
import { cn } from '@/lib/utils';

/** Tailwind classes per color role: red forgetting, yellow fading, green remembered, gray new. */
const TONES: Record<FamiliarityTone, { text: string; soft: string; bar: string; stroke: string }> = {
  neutral: { text: 'text-muted-foreground', soft: 'bg-muted', bar: 'bg-muted-foreground', stroke: 'rgb(var(--muted-foreground))' },
  red: { text: 'text-destructive', soft: 'bg-destructive-soft', bar: 'bg-destructive', stroke: 'rgb(var(--destructive))' },
  yellow: { text: 'text-caution', soft: 'bg-caution-soft', bar: 'bg-caution', stroke: 'rgb(var(--caution))' },
  green: { text: 'text-success', soft: 'bg-success-soft', bar: 'bg-success', stroke: 'rgb(var(--success))' },
};

/** Color classes for a recall level; use `recallLevelOfAverage` for a set's average. */
export const recallClasses = (level: RecallLevel) => TONES[recallTone(level)];

/** Color classes for a set's tally (gray when it has no rated cards). */
export const tallyClasses = (tally: RecallTally) => recallClasses(recallLevelOfAverage(tally.average));

/** A card's recall as a pill: `기억 확률 N%`, or `새 카드` before its first quiz answer. */
export function RecallBadge({ card, now }: { card: MemoryCard; now: number }) {
  const percent = recallPercent(card, now);
  const tone = recallClasses(recallLevel(card, now));
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold leading-4', tone.soft, tone.text)}>
      {percent === undefined ? RECALL_LEVEL_LABEL.new : <>기억 확률 <span className="tabular-nums">{percent}%</span></>}
    </span>
  );
}
