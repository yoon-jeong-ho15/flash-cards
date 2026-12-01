import React from 'react';
import { Card as CardType } from '../../types';
import { RichTextViewer } from '../editor/RichTextViewer';
import { Pencil, Trash2, Check } from 'lucide-react';
import { ImageWithSkeleton } from '../common/ImageWithSkeleton';
import { cn } from '@/lib/utils';

interface FlashcardProps {
  card: CardType;
  isFlipped: boolean;
  onFlip: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}

/** One side of the study card, styled after the mobile StudyCard. */
function Face({
  card,
  back,
  hidden,
  onEdit,
  onDelete,
}: {
  card: CardType;
  back: boolean;
  hidden: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const image = back ? card.backImageUrl || card.imageUrl : card.frontImageUrl;
  const stop = (action: () => void) => (event: React.MouseEvent) => {
    event.stopPropagation();
    action();
  };
  return (
    <div
      aria-hidden={hidden}
      ref={(node) => {
        if (node) node.inert = hidden;
      }}
      className={cn(
        back ? 'card-face-back' : 'card-face-front',
        'flex flex-col rounded-sheet border bg-card p-[22px] shadow-[0_2px_4px_rgb(23_23_28/0.04),0_16px_40px_rgb(23_23_28/0.06)] dark:shadow-none',
        card.learned ? 'border-success-border' : 'border-[color:var(--surface-border)]'
      )}
    >
      <div className="flex shrink-0 items-center justify-between gap-1">
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              'rounded-[9px] px-[13px] py-1.5 text-[11px] font-bold',
              back ? 'bg-success-soft text-success' : 'bg-accent text-primary'
            )}
          >
            {back ? '답변' : '질문'}
          </span>
          {card.learned && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-success-border bg-success-soft px-2 py-1 text-[11px] font-bold text-success">
              <Check className="h-3 w-3" strokeWidth={3} />
              알아요
            </span>
          )}
        </div>
        <div className="-mr-3 flex items-center">
          {onDelete && (
            <button
              type="button"
              onClick={stop(onDelete)}
              title="카드 삭제"
              aria-label="카드 삭제"
              className="flex h-11 w-11 items-center justify-center rounded-full text-icon transition-colors hover:bg-destructive-soft hover:text-destructive"
            >
              <Trash2 className="h-[17px] w-[17px]" />
            </button>
          )}
          {onEdit && (
            <button
              type="button"
              onClick={stop(onEdit)}
              title="카드 내용 수정 (E)"
              aria-label="카드 내용 수정"
              className="flex h-11 w-11 items-center justify-center rounded-full text-icon transition-colors hover:bg-muted hover:text-foreground"
            >
              <Pencil className="h-[17px] w-[17px]" />
            </button>
          )}
        </div>
      </div>
      <div className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto px-4 py-3">
        <div className={cn('my-auto w-full', !back && 'text-center')}>
          {image && (
            <ImageWithSkeleton
              src={image}
              alt={back ? '카드 설명 이미지' : '앞면 문제/개념 이미지'}
              containerClassName="mx-auto mb-4 flex max-h-[180px] min-h-[100px] w-full cursor-zoom-in items-center justify-center overflow-hidden rounded-control bg-muted"
              className="mx-auto max-h-[180px] object-contain"
              onClick={(event) => {
                event.stopPropagation();
                window.open(image, '_blank');
              }}
              title="클릭하여 원본 이미지 보기"
            />
          )}
          <RichTextViewer
            html={back ? card.definitionRichText : card.termRichText}
            textSize={back ? 'lg' : '2xl'}
            className={back ? 'text-left leading-relaxed' : 'text-center font-bold tracking-tight'}
          />
        </div>
      </div>
      <div className="flex min-h-[42px] shrink-0 items-center justify-center gap-2 border-t border-border pt-3 text-xs font-medium text-muted-foreground">
        {back ? (
          '다시 누르면 앞면으로 돌아가요'
        ) : (
          <>
            <span className="md:hidden">카드를 누르면 답이 보여요</span>
            <span className="hidden md:inline">
              카드를 누르거나{' '}
              <kbd className="inline-flex h-5 items-center rounded-md bg-muted px-1.5 font-sans text-[11px] font-semibold">Space</kbd>{' '}
              를 눌러 답 확인
            </span>
          </>
        )}
      </div>
    </div>
  );
}

export const Flashcard: React.FC<FlashcardProps> = ({ card, isFlipped, onFlip, onEdit, onDelete }) => (
  <div
    role="group"
    aria-label="학습 카드"
    className="perspective-1200 mx-auto h-full w-full cursor-pointer select-none rounded-sheet"
    tabIndex={0}
    onKeyDown={(event) => {
      if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        onFlip();
      }
    }}
    onClick={onFlip}
  >
    <div
      className={`relative h-full w-full transform-style-3d transition-transform duration-300 ease-out ${
        isFlipped ? 'rotate-y-180' : ''
      }`}
    >
      <Face card={card} back={false} hidden={isFlipped} onEdit={onEdit} onDelete={onDelete} />
      <Face card={card} back hidden={!isFlipped} onEdit={onEdit} onDelete={onDelete} />
    </div>
  </div>
);
