import React from 'react';
import { ChevronRight, ListChecks, ListTodo } from 'lucide-react';
import { QUIZ_MODE_LABEL } from '@flashcards/types';
import type { QuizMode } from '../../types';
import { Modal } from '../common/Modal';
import { cn } from '@/lib/utils';

interface QuizModeModalProps {
  title: string;
  /** Which kinds of test these cards can make; a kind it can't is shown with the reason. */
  available: Record<QuizMode, boolean>;
  onClose: () => void;
  onChoose: (mode: QuizMode) => void;
}

const OPTIONS = [
  {
    mode: 'choice',
    Icon: ListChecks,
    description: '뜻을 보고 알맞은 앞면을 4개 중에서 골라요.',
    unavailable: '앞면이 서로 다른 카드가 2장 이상 필요해요.',
  },
  {
    mode: 'list',
    Icon: ListTodo,
    description: '앞면을 보고 뒷면의 항목을 모두 골라요.',
    unavailable: '뒷면에 항목을 한 줄씩 적은 카드가 여러 장 필요해요.',
  },
] as const;

/** Asks which kind of test to take before it starts. */
export const QuizModeModal: React.FC<QuizModeModalProps> = ({ title, available, onClose, onChoose }) => (
  <Modal isOpen onClose={onClose} title="테스트 방식 선택" maxWidth="sm">
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="line-clamp-3 break-words font-bold">{title}</p>
        <p className="text-sm text-muted-foreground">어떤 방식으로 테스트할까요?</p>
      </div>
      <div className="flex flex-col gap-2.5">
        {OPTIONS.map(({ mode, Icon, description, unavailable }) => (
          <button
            key={mode}
            type="button"
            disabled={!available[mode]}
            onClick={() => onChoose(mode)}
            className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3.5 text-left transition-colors enabled:hover:border-primary enabled:hover:bg-primary/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring enabled:active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                mode === 'list' ? 'bg-primary/10 text-primary' : 'bg-muted text-foreground'
              )}
            >
              <Icon className="h-[22px] w-[22px]" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-base font-bold">{QUIZ_MODE_LABEL[mode]}</span>
              <span className="text-xs text-muted-foreground">{available[mode] ? description : unavailable}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        ))}
      </div>
    </div>
  </Modal>
);
