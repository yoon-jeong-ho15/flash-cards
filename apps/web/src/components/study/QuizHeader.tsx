import { X } from 'lucide-react';

interface QuizHeaderProps {
  title: string;
  /** What this quiz asks for, as shown next to the title. */
  mode: string;
  round: number;
  index: number;
  total: number;
  /** Whether the question on screen is answered; it then counts as progress. */
  answered: boolean;
  correctCount: number;
  onExit: () => void;
}

/** The top of a quiz question: exit, progress, and how the round is going. */
export function QuizHeader({ title, mode, round, index, total, answered, correctCount, onExit }: QuizHeaderProps) {
  const position = ((index + (answered ? 1 : 0)) / total) * 100;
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
          aria-valuenow={index + 1}
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-track"
        >
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${position}%` }} />
        </div>
        <span aria-live="polite" className="shrink-0 rounded-[10px] bg-accent px-2.5 py-[7px] text-[11px] font-bold tabular-nums text-primary">
          문제 {index + 1}/{total}
        </span>
      </header>
      <div className="flex items-center gap-2 px-5">
        <h1 className="text-label min-w-0 flex-1 truncate">
          {title} · {mode} · {round}회차
        </h1>
        <span className="text-label text-success">정답 {correctCount}개</span>
      </div>
    </>
  );
}
