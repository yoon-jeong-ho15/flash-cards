import React from 'react';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { CardSet } from '../../types';
import { Button } from '@/components/ui/button';
import { familiarityClasses } from '../common/FamiliarityBadge';

interface StudyCompleteProps {
  set: Pick<CardSet, 'title'>;
  sourceType?: '세트' | '폴더' | '오늘';
  totalCards: number;
  againCount: number;
  averageScore: number;
  roundCount: number;
  onRestartAll: () => void;
  onRestartAgain: () => void;
  onBackToSet: () => void;
  onContinue?: () => void;
  /** The next step of today's bundle, shown as the main action. */
  nextStep?: { label: string; onClick: () => void };
}

/** The mobile result ring: remembered cards over the round, drawn in the success color. */
export function ResultRing({
  percent,
  label,
  caption = '기억',
  stroke = 'rgb(var(--success))',
}: {
  percent: number;
  label: string;
  caption?: string;
  stroke?: string;
}) {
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
            stroke={stroke}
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
  againCount,
  averageScore,
  roundCount,
  onRestartAll,
  onRestartAgain,
  onBackToSet,
  onContinue,
  nextStep,
}) => {
  const percent = Math.min(100, Math.max(0, averageScore));
  const tone = familiarityClasses(averageScore);
  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-6 px-5 pb-10 pt-10 sm:pt-16">
      <div className="flex flex-col items-center gap-[18px]">
        <ResultRing percent={percent} label={`${averageScore}점`} caption="친숙도" stroke={tone.stroke} />
        <div className="flex flex-col items-center gap-1.5 text-center">
          <p className="text-label">
            {cardSet.title} · {roundCount}회차
          </p>
          <h1 className="page-title">{againCount === 0 ? '끝까지 살펴봤어요!' : '학습을 마쳤어요'}</h1>
          <p className="text-[13px] leading-5 text-muted-foreground">
            {againCount === 0
              ? `전체 ${totalCards}장을 살펴봤어요.`
              : `전체 ${totalCards}장 중 ${againCount}장을 다시 보기로 표시했어요.`}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="flex flex-col gap-0.5 rounded-card bg-card p-3.5">
          <span className="text-[13px] leading-5 text-muted-foreground">친숙도</span>
          <span className={`text-xl font-bold tabular-nums ${tone.text}`}>{averageScore}점</span>
        </div>
        <div className="flex flex-col gap-0.5 rounded-card bg-card p-3.5">
          <span className="text-[13px] leading-5 text-muted-foreground">다시 볼 카드</span>
          <span className="text-xl font-bold tabular-nums text-warm">{againCount}장</span>
        </div>
      </div>
      <div className="flex flex-col gap-2.5">
        {nextStep && (
          <Button onClick={nextStep.onClick} rightIcon={<ArrowRight className="h-[18px] w-[18px]" />}>
            {nextStep.label}
          </Button>
        )}
        <Button
          variant={nextStep ? 'secondary' : undefined}
          className={nextStep ? 'bg-card hover:bg-accent' : undefined}
          onClick={onRestartAgain}
          disabled={againCount === 0}
          leftIcon={<RotateCcw className="h-[18px] w-[18px]" />}
        >
          다시 볼 카드만 다시 학습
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
          {sourceType === '폴더' ? '폴더로 돌아가기' : sourceType === '오늘' ? '오늘로 돌아가기' : '세트로 돌아가기'}
        </Button>
      </div>
    </div>
  );
};
