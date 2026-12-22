import React from 'react';
import { ChevronRight } from 'lucide-react';
import { examLine, type ExamPlan, type TodayPicks } from '@flashcards/types';

interface ExamNoticeProps {
  picks: TodayPicks;
  plan: ExamPlan;
  onOpenSettings: () => void;
}

/** The exam countdown above today's blocks. */
export const ExamNotice: React.FC<ExamNoticeProps> = ({ picks, plan, onOpenSettings }) => {
  const line = examLine(plan, picks.day, picks.sprintExam !== undefined);
  return (
    <button
      type="button"
      onClick={onOpenSettings}
      aria-label={`${line}, 시험일 설정 열기`}
      className="-my-1 flex min-h-11 items-center gap-1 self-start rounded-control text-left text-[15px] font-semibold leading-[22px] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/25"
    >
      <span className="break-keep">{line}</span>
      <ChevronRight aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-icon" />
    </button>
  );
};
