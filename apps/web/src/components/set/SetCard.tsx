import React, { memo } from 'react';
import { CardSet } from '../../types';
import { Progress } from '@/components/ui/progress';
import { CollectionIcon } from '../common/Cover';
import { cn } from '@/lib/utils';

interface SetCardProps {
  set: CardSet;
  cardsCount: number;
  learnedCount: number;
  parentFolderTitle?: string | null;
  showFolderBadge?: boolean;
  onNavigateSet: (setId: string) => void;
}

/** The mobile SetSummary: title and set icon, details, a status pill and a learned-progress bar. */
export const SetCard: React.FC<SetCardProps> = memo(
  ({ set: cardSet, cardsCount, learnedCount, parentFolderTitle, showFolderBadge = true, onNavigateSet }) => {
    const complete = cardsCount > 0 && learnedCount === cardsCount;
    const progress = cardsCount ? Math.round((learnedCount / cardsCount) * 100) : 0;
    const detail = showFolderBadge
      ? `카드 ${cardsCount}장 · ${parentFolderTitle || '미분류'}`
      : cardsCount
        ? `카드 ${cardsCount}장`
        : '학습할 카드가 없어요';
    return (
      <button
        type="button"
        onClick={() => onNavigateSet(cardSet.id)}
        aria-label={`${cardSet.title} 세트 열기, 카드 ${cardsCount}장, ${learnedCount}장 학습 완료`}
        className="surface surface-interactive flex min-h-[152px] w-full flex-col gap-2 p-4 text-left"
      >
        <span className="flex w-full items-start gap-2">
          <span className="line-clamp-2 min-w-0 flex-1 text-base font-bold leading-[22px] tracking-[-0.3px]">
            {cardSet.title}
          </span>
          <CollectionIcon kind="set" size={28} />
        </span>
        <span className="flex w-full flex-1 flex-col gap-1">
          <span className="text-caption truncate">{detail}</span>
          {cardSet.description && (
            <span className="line-clamp-2 text-[13px] leading-5 text-muted-foreground">{cardSet.description}</span>
          )}
        </span>
        <span className="flex w-full items-center justify-between gap-2">
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[11px] font-medium leading-4',
              complete ? 'bg-success-soft text-success' : 'bg-muted text-foreground'
            )}
          >
            {complete ? '학습 완료' : `카드 ${cardsCount}장`}
          </span>
          {!complete && cardsCount > 0 && (
            <span className="text-[11px] font-medium text-success">{learnedCount}장 기억</span>
          )}
        </span>
        <Progress value={progress} aria-label={`${cardSet.title} 학습 진행률`} />
      </button>
    );
  }
);
SetCard.displayName = 'SetCard';
