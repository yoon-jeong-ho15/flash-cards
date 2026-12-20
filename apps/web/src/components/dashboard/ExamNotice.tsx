import React, { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  SLOW_ASK_PAUSE_DAYS,
  SLOW_NEW_CARDS,
  addDays,
  effectiveMemory,
  examNotice,
  reviewBacklog,
  type Card,
  type ExamPlan,
  type ReviewPicks,
} from '@flashcards/types';
import { useExamPlan } from '../../hooks/useExamPlan';
import { showAlert } from '../../lib/dialog';
import { Button } from '@/components/ui/button';

interface ExamNoticeProps {
  picks: ReviewPicks;
  cards: Card[];
  onOpenSettings: () => void;
}

/** The exam countdown above today's bundles, and the offer of fewer new cards when reviews pile up. */
export const ExamNotice: React.FC<ExamNoticeProps> = ({ picks, cards, onOpenSettings }) => {
  const { plan, update } = useExamPlan();
  const counts = useMemo(() => {
    const today = new Set(picks.bundles.new);
    const unseen = cards.filter((card) => !effectiveMemory(card));
    return {
      newLeft: unseen.length,
      newToday: unseen.filter((card) => today.has(card.id)).length,
      backlog: reviewBacklog(cards, picks),
    };
  }, [cards, picks]);
  const { line, note, askSlow } = examNotice({ plan, day: picks.day, rule: picks.rule, ...counts });

  const save = (patch: Partial<ExamPlan>) => {
    if (!update(patch)) void showAlert('브라우저 저장 공간을 확인해 주세요.', { title: '저장하지 못했어요' });
  };

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={onOpenSettings}
        aria-label={`${line}, 시험일 설정 열기`}
        className="-my-1 flex min-h-11 items-center gap-1 self-start rounded-control text-left text-[15px] font-semibold leading-[22px] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/25"
      >
        <span className="break-keep">{line}</span>
        <ChevronRight aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-icon" />
      </button>
      {note && <p role="status" className="text-[13px] leading-5 text-muted-foreground">{note}</p>}
      {askSlow && (
        <section aria-label="밀린 복습 안내" className="surface flex flex-col gap-3 p-4">
          <div className="flex flex-col gap-0.5">
            <p className="text-[15px] font-semibold">밀린 복습이 {counts.backlog}장이에요</p>
            <p className="text-[13px] leading-5 text-muted-foreground">새 카드를 잠시 {SLOW_NEW_CARDS}장으로 줄일까요?</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button size="sm" onClick={() => save({ slowNew: true })}>{SLOW_NEW_CARDS}장으로 줄이기</Button>
            <Button size="sm" variant="secondary" onClick={() => save({ slowAskAfter: addDays(picks.day, SLOW_ASK_PAUSE_DAYS) })}>
              그대로 할게요
            </Button>
          </div>
        </section>
      )}
    </div>
  );
};
