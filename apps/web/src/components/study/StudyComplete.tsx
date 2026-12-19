import React from 'react';
import { RotateCcw } from 'lucide-react';
import { CardSet } from '../../types';
import { Button } from '@/components/ui/button';
import { RECALL_LEVEL_LABEL, type RecallTally } from '@flashcards/types';
import { tallyClasses } from '../common/RecallBadge';
import { ResultRing } from './ResultRing';

interface StudyCompleteProps {
  set: Pick<CardSet, 'title'>;
  sourceType?: '세트' | '폴더' | '오늘';
  totalCards: number;
  againCount: number;
  /** Recall of the set's cards, measured when the round ends. */
  recall: RecallTally;
  roundCount: number;
  onRestartAll: () => void;
  onRestartAgain: () => void;
  onBackToSet: () => void;
  onContinue?: () => void;
}

export const StudyComplete: React.FC<StudyCompleteProps> = ({
  set: cardSet,
  sourceType = '세트',
  totalCards,
  againCount,
  recall,
  roundCount,
  onRestartAll,
  onRestartAgain,
  onBackToSet,
  onContinue,
}) => {
  const rated = recall.average !== undefined;
  const percent = rated ? Math.min(100, Math.max(0, Math.round(recall.average!))) : 0;
  const tone = tallyClasses(recall);
  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-6 px-5 pb-10 pt-10 sm:pt-16">
      <div className="flex flex-col items-center gap-[18px]">
        <ResultRing percent={percent} label={rated ? `${percent}%` : RECALL_LEVEL_LABEL.new} caption="기억 확률" stroke={tone.stroke} />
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
          <span className="text-[13px] leading-5 text-muted-foreground">기억 확률</span>
          <span className={`text-xl font-bold tabular-nums ${tone.text}`}>
            {rated ? `${percent}%` : `${RECALL_LEVEL_LABEL.new} ${recall.newCount}장`}
          </span>
        </div>
        <div className="flex flex-col gap-0.5 rounded-card bg-card p-3.5">
          <span className="text-[13px] leading-5 text-muted-foreground">다시 볼 카드</span>
          <span className="text-xl font-bold tabular-nums text-warm">{againCount}장</span>
        </div>
      </div>
      <div className="flex flex-col gap-2.5">
        <Button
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
