import React from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ResultRing } from './ResultRing';

interface QuizResultProps {
  title: string;
  round: number;
  total: number;
  correctCount: number;
  wrongCount: number;
  /** One line under the headline. */
  summary: string;
  backLabel: string;
  /** Back to the last question, to look at it again or edit its card. */
  onPrevious: () => void;
  onRetryWrong: () => void;
  onRestartAll: () => void;
  onExit: () => void;
  /** One row per wrong question; each quiz shows its answers its own way. */
  children: React.ReactNode;
}

/** The end of a quiz round: the score, the wrong questions, and ways to go again. */
export function QuizResult({
  title,
  round,
  total,
  correctCount,
  wrongCount,
  summary,
  backLabel,
  onPrevious,
  onRetryWrong,
  onRestartAll,
  onExit,
  children,
}: QuizResultProps) {
  const percent = total ? Math.round((correctCount / total) * 100) : 0;
  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-6 px-5 pb-10 pt-10 sm:pt-16">
      <div className="flex flex-col items-center gap-[18px]">
        <ResultRing percent={percent} label={`${correctCount}/${total}`} caption="정답" />
        <div className="flex flex-col items-center gap-1.5 text-center">
          <p className="text-label">
            {title} · 테스트 {round}회차
          </p>
          <h1 className="page-title">{wrongCount ? '테스트를 마쳤어요' : '모두 맞혔어요!'}</h1>
          <p className="text-[13px] leading-5 text-muted-foreground">
            {summary}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="flex flex-col gap-0.5 rounded-card bg-card p-3.5">
          <span className="text-[13px] leading-5 text-muted-foreground">맞힌 문제</span>
          <span className="text-xl font-bold tabular-nums text-success">{correctCount}개</span>
        </div>
        <div className="flex flex-col gap-0.5 rounded-card bg-card p-3.5">
          <span className="text-[13px] leading-5 text-muted-foreground">틀린 문제</span>
          <span className="text-xl font-bold tabular-nums text-warm">{wrongCount}개</span>
        </div>
      </div>
      {wrongCount > 0 && (
        <section className="flex flex-col gap-2.5">
          <h2 className="text-h2">틀린 문제</h2>
          <ul className="overflow-hidden rounded-card bg-card">
            {children}
          </ul>
        </section>
      )}
      <div className="flex flex-col gap-2.5">
        <Button
          onClick={onRetryWrong}
          disabled={!wrongCount}
          leftIcon={<RotateCcw className="h-[18px] w-[18px]" />}
        >
          틀린 문제 다시 풀기
        </Button>
        <Button variant="secondary" className="bg-card hover:bg-accent" onClick={onRestartAll}>
          전체 다시 풀기
        </Button>
        <Button variant="secondary" className="bg-card hover:bg-accent" onClick={onPrevious}>
          마지막 문제로 돌아가기
        </Button>
        <Button variant="secondary" className="bg-card hover:bg-accent" onClick={onExit}>
          {backLabel}
        </Button>
      </div>
    </div>
  );
}
