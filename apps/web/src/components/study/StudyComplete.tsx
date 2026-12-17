import React from 'react';
import { RotateCcw } from 'lucide-react';
import { CardSet } from '../../types';
import { Button } from '@/components/ui/button';

interface StudyCompleteProps {
  set: Pick<CardSet, 'title'>;
  sourceType?: '세트' | '폴더';
  totalCards: number;
  difficultCardsCount: number;
  roundCount: number;
  onRestartAll: () => void;
  onRestartDifficultOnly: () => void;
  onBackToSet: () => void;
  onContinue?: () => void;
}

/** The mobile result ring: remembered cards over the round, drawn in the success color. */
export function ResultRing({ percent, label, caption = '기억' }: { percent: number; label: string; caption?: string }) {
  const r = 54;
  const circumference = 2 * Math.PI * r;
  return (
    <div role="img" aria-label={`${caption === '기억' ? '기억한 카드' : caption} ${label}, ${percent}%`} className="relative flex h-[132px] w-[132px] flex-col items-center justify-center">
      <svg width="132" height="132" viewBox="0 0 132 132" className="absolute inset-0" aria-hidden="true">
        <circle cx="66" cy="66" r={r} fill="none" stroke="rgb(var(--track))" strokeWidth="12" />
        {percent > 0 && (
          <circle
            cx="66"
            cy="66"
            r={r}
            fill="none"
            stroke="rgb(var(--success))"
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={`${(circumference * percent) / 100} ${circumference}`}
            transform="rotate(-90 66 66)"
          />
        )}
      </svg>
      <span className="text-[28px] font-bold leading-9 tracking-[-0.6px] tabular-nums">{label}</span>
      <span className="text-caption">{caption}</span>
    </div>
  );
}

export const StudyComplete: React.FC<StudyCompleteProps> = ({
  set: cardSet,
  sourceType = '세트',
  totalCards,
  difficultCardsCount,
  roundCount,
  onRestartAll,
  onRestartDifficultOnly,
  onBackToSet,
  onContinue,
}) => {
  const known = Math.max(0, totalCards - difficultCardsCount);
  const percent = totalCards ? Math.round((known / totalCards) * 100) : 0;
  const complete = totalCards > 0 && difficultCardsCount === 0;
  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-6 px-5 pb-10 pt-10 sm:pt-16">
      <div className="flex flex-col items-center gap-[18px]">
        <ResultRing percent={percent} label={`${known}/${totalCards}`} />
        <div className="flex flex-col items-center gap-1.5 text-center">
          <p className="text-label">
            {cardSet.title} · {roundCount}회차
          </p>
          <h1 className="page-title">{complete ? '모두 기억했어요!' : '학습을 마쳤어요'}</h1>
          <p className="text-[13px] leading-5 text-muted-foreground">
            {complete
              ? '모든 카드를 기억했어요. 가끔 다시 복습해 주세요.'
              : `전체 ${totalCards}장 중 ${known}장을 기억했어요.`}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="flex flex-col gap-0.5 rounded-card bg-card p-3.5">
          <span className="text-[13px] leading-5 text-muted-foreground">기억했어요</span>
          <span className="text-xl font-bold tabular-nums text-success">{known}장</span>
        </div>
        <div className="flex flex-col gap-0.5 rounded-card bg-card p-3.5">
          <span className="text-[13px] leading-5 text-muted-foreground">다시 볼 카드</span>
          <span className="text-xl font-bold tabular-nums text-warm">{difficultCardsCount}장</span>
        </div>
      </div>
      <div className="flex flex-col gap-2.5">
        <Button
          onClick={onRestartDifficultOnly}
          disabled={!difficultCardsCount}
          leftIcon={<RotateCcw className="h-[18px] w-[18px]" />}
        >
          미학습 카드 다시 학습
        </Button>
        <Button variant="secondary" className="bg-card hover:bg-accent" onClick={onRestartAll} disabled={!totalCards}>
          전체 카드 다시 학습
        </Button>
        {onContinue && (
          <Button variant="secondary" className="bg-card hover:bg-accent" onClick={onContinue}>
            현재 카드로 돌아가기
          </Button>
        )}
        <Button variant="secondary" className="bg-card hover:bg-accent" onClick={onBackToSet}>
          {sourceType === '폴더' ? '폴더로 돌아가기' : '세트로 돌아가기'}
        </Button>
      </div>
    </div>
  );
};
