import React, { memo } from 'react';
import { CardSet } from '../../types';
import { Progress } from '@/components/ui/progress';
import { CollectionIcon } from '../common/Cover';
import { recallSummary, type RecallTally } from '@flashcards/types';
import { tallyClasses } from '../common/FamiliarityBadge';

interface SetCardProps {
  set: CardSet;
  tally: RecallTally;
  parentFolderTitle?: string | null;
  showFolderBadge?: boolean;
  onNavigateSet: (setId: string) => void;
}

/** The mobile SetSummary: title and set icon, details, a count pill and a recall bar. */
export const SetCard: React.FC<SetCardProps> = memo(
  ({ set: cardSet, tally, parentFolderTitle, showFolderBadge = true, onNavigateSet }) => {
    const cardsCount = tally.total;
    const percent = tally.average === undefined ? 0 : Math.min(100, Math.max(0, Math.round(tally.average)));
    const tone = tallyClasses(tally);
    const summary = recallSummary(tally);
    const detail = showFolderBadge
      ? `카드 ${cardsCount}장 · ${parentFolderTitle || '미분류'}`
      : cardsCount
        ? `카드 ${cardsCount}장`
        : '학습할 카드가 없어요';
    return (
      <button
        type="button"
        onClick={() => onNavigateSet(cardSet.id)}
        aria-label={`${cardSet.title} 세트 열기, 카드 ${cardsCount}장${summary ? `, ${summary}` : ''}`}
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
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium leading-4 text-foreground">
            카드 {cardsCount}장
          </span>
          <span className={`truncate text-[11px] font-medium ${tone.text}`}>{summary}</span>
        </span>
        <Progress value={percent} indicatorClassName={tone.bar} aria-label={`${cardSet.title} 기억 확률`} />
      </button>
    );
  }
);
SetCard.displayName = 'SetCard';
