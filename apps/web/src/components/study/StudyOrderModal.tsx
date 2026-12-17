import React from 'react';
import { ChevronRight, Layers, Shuffle } from 'lucide-react';
import { Modal } from '../common/Modal';
import { cn } from '@/lib/utils';

interface StudyOrderModalProps {
  title: string;
  /** How many cards the session will cover, shown under the set title. */
  count?: number;
  onClose: () => void;
  onChoose: (shuffle: boolean) => void;
}

const OPTIONS = [
  { shuffle: false, Icon: Layers, label: '정방향 학습', description: '카드를 등록된 순서대로 학습해요.' },
  { shuffle: true, Icon: Shuffle, label: '랜덤 학습', description: '카드를 무작위로 섞어서 학습해요.' },
] as const;

/** Asks, before a set's study session starts, whether to keep the card order or shuffle it. */
export const StudyOrderModal: React.FC<StudyOrderModalProps> = ({ title, count, onClose, onChoose }) => (
  <Modal isOpen onClose={onClose} title="학습 순서 선택" maxWidth="sm">
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="line-clamp-3 break-words font-bold">{title}</p>
        <p className="text-sm text-muted-foreground">
          {count !== undefined ? `${count}장을 어떤 순서로 학습할까요?` : '어떤 순서로 학습할까요?'}
        </p>
      </div>
      <div className="flex flex-col gap-2.5">
        {OPTIONS.map(({ shuffle, Icon, label, description }) => (
          <button
            key={label}
            type="button"
            onClick={() => onChoose(shuffle)}
            className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3.5 text-left transition-colors hover:border-primary hover:bg-primary/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99]"
          >
            <span
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                shuffle ? 'bg-primary/10 text-primary' : 'bg-muted text-foreground'
              )}
            >
              <Icon className="h-[22px] w-[22px]" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-base font-bold">{label}</span>
              <span className="text-xs text-muted-foreground">{description}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        ))}
      </div>
    </div>
  </Modal>
);
