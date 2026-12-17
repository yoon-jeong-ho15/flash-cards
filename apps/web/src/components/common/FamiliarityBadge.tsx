import React from 'react';
import { familiarityLevel } from '@flashcards/types';
import { cn } from '@/lib/utils';

const LEVELS = {
  unrated: { label: '새 카드', className: 'bg-muted text-muted-foreground' },
  unfamiliar: { label: '낯섦', className: 'bg-warm-soft text-warm' },
  learning: { label: '익숙해지는 중', className: 'bg-muted text-foreground' },
  familiar: { label: '익숙함', className: 'bg-success-soft text-success' },
} as const;

/** A card's familiarity as a pill: the level name and, once rated, the score. */
export function FamiliarityBadge({ score }: { score: number | undefined }) {
  const level = familiarityLevel(score);
  const { label, className } = LEVELS[level];
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold leading-4', className)}>
      {label}
      {level !== 'unrated' && <span className="tabular-nums">{score}점</span>}
    </span>
  );
}
