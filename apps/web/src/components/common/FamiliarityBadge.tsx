import React from 'react';
import { familiarityLevel, familiarityTone, type FamiliarityTone } from '@flashcards/types';
import { cn } from '@/lib/utils';

const LABELS = {
  unrated: '새 카드',
  unfamiliar: '낯섦',
  learning: '익숙해지는 중',
  familiar: '익숙함',
} as const;

/** Tailwind classes per color role: red unfamiliar, yellow learning, green familiar. */
const TONES: Record<FamiliarityTone, { text: string; soft: string; bar: string; stroke: string }> = {
  neutral: { text: 'text-muted-foreground', soft: 'bg-muted', bar: 'bg-muted-foreground', stroke: 'rgb(var(--muted-foreground))' },
  red: { text: 'text-destructive', soft: 'bg-destructive-soft', bar: 'bg-destructive', stroke: 'rgb(var(--destructive))' },
  yellow: { text: 'text-caution', soft: 'bg-caution-soft', bar: 'bg-caution', stroke: 'rgb(var(--caution))' },
  green: { text: 'text-success', soft: 'bg-success-soft', bar: 'bg-success', stroke: 'rgb(var(--success))' },
};

/** Color classes for a score; pass undefined for unrated (or a set with no cards). */
export const familiarityClasses = (score: number | undefined) => TONES[familiarityTone(score)];

/** A card's familiarity as a pill: the level name and, once rated, the score. */
export function FamiliarityBadge({ score }: { score: number | undefined }) {
  const level = familiarityLevel(score);
  const tone = familiarityClasses(score);
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold leading-4', tone.soft, tone.text)}>
      {LABELS[level]}
      {level !== 'unrated' && <span className="tabular-nums">{score}점</span>}
    </span>
  );
}
