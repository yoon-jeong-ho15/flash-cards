import { X } from 'lucide-react';
import type { QuizHeaderProgress } from '@flashcards/shared';

interface QuizHeaderProps {
  title: string;
  /** What this quiz asks for, as shown next to the title. */
  mode: string;
  round: number;
  progress: QuizHeaderProgress;
  /** Whether the question on screen is answered; it then counts as progress. */
  answered: boolean;
  onExit: () => void;
}

/** The top of a quiz question: exit, progress, and how the round is going. */
export function QuizHeader({ title, mode, round, progress, answered, onExit }: QuizHeaderProps) {
  const { position, total, correctCount, isCorrectThisVisitOnly } = progress;
  const percent = ((position - (answered ? 0 : 1)) / total) * 100;
  return (
    <>
      <header className="flex items-center gap-3 px-3 py-2">
        <button
          type="button"
          onClick={onExit}
          title="테스트 나가기 (Esc)"
          aria-label="테스트 나가기"
          className="flex h-11 w-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-card"
        >
          <X className="h-[22px] w-[22px]" />
        </button>
        <div
          role="progressbar"
          aria-label="테스트 진행"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={position}
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-track"
        >
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${percent}%` }} />
        </div>
        <span aria-live="polite" className="shrink-0 rounded-[10px] bg-accent px-2.5 py-[7px] text-[11px] font-bold tabular-nums text-primary">
          문제 {position}/{total}
        </span>
      </header>
      <div className="flex items-center gap-2 px-5">
        <h1 className="text-label min-w-0 flex-1 truncate">
          {title} · {mode} · {round}회차
        </h1>
        <span className="text-label text-success">{isCorrectThisVisitOnly ? '이번 정답' : '정답'} {correctCount}개</span>
      </div>
    </>
  );
}
