import React, { memo } from 'react';
import { Card as CardType } from '../../types';
import { RichTextViewer } from '../editor/RichTextViewer';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { Check, Pencil } from 'lucide-react';
import { ImageWithSkeleton } from '../common/ImageWithSkeleton';
import { cn } from '@/lib/utils';

interface SetCardPreviewItemProps {
  card: CardType;
  index: number;
  layout?: 'grid' | 'list';
  highlighted?: boolean;
  onEdit: (cardId: string) => void;
}

function Side({ label, html, image, imageLabel }: { label: string; html: string; image?: string; imageLabel: string }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <span className="text-label">{label}</span>
      <div className="min-w-0 text-[15px] leading-[22px]">
        <RichTextViewer html={html} textSize="base" />
      </div>
      {image && (
        <ImageWithSkeleton
          src={image}
          alt={imageLabel}
          containerClassName="h-[120px] w-full cursor-zoom-in overflow-hidden rounded-control bg-muted"
          className="h-full w-full object-contain"
          onClick={() => window.open(image, '_blank')}
          title={`${imageLabel} 크게 보기`}
        />
      )}
    </div>
  );
}

/** A card in the set's list, as on mobile: number and edit, question, answer, and a learned checkbox. */
export const SetCardPreviewItem: React.FC<SetCardPreviewItemProps> = memo(({ card, index, onEdit, layout = 'list', highlighted = false }) => {
  const setLearned = useFlashcardStore((state) => state.setCardLearned);
  return (
    <div
      data-card-id={card.id}
      className={cn(
        'surface flex scroll-mt-24 flex-col gap-2.5 p-3.5 transition-shadow duration-500',
        highlighted && 'ring-2 ring-primary'
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-label tabular-nums">{String(index + 1).padStart(2, '0')}</span>
        <button
          type="button"
          onClick={() => onEdit(card.id)}
          aria-label="카드 수정"
          title="카드 수정"
          className="-my-2 -mr-1.5 flex h-11 w-11 items-center justify-center rounded-full text-icon transition-colors hover:bg-muted hover:text-foreground"
        >
          <Pencil className="h-4 w-4" />
        </button>
      </div>
      <div className={cn('flex flex-col gap-2.5', layout === 'list' && 'md:flex-row md:gap-5')}>
        <Side label="질문" html={card.termRichText} image={card.frontImageUrl} imageLabel="앞면 첨부 이미지" />
        <div className={cn('h-px shrink-0 bg-border', layout === 'list' && 'md:h-auto md:w-px')} />
        <Side label="답변" html={card.definitionRichText} image={card.backImageUrl || card.imageUrl} imageLabel="뒷면 첨부 이미지" />
      </div>
      <button
        type="button"
        role="checkbox"
        aria-checked={card.learned}
        onClick={() => setLearned(card.id, !card.learned)}
        className="inline-flex min-h-11 items-center gap-2 self-start"
      >
        <span
          className={cn(
            'flex h-[22px] w-[22px] items-center justify-center rounded-[7px] border-[1.5px]',
            card.learned ? 'border-success bg-success-soft text-success' : 'border-border bg-card'
          )}
        >
          {card.learned && <Check className="h-[13px] w-[13px]" strokeWidth={3} />}
        </span>
        <span className={cn('text-xs font-semibold', card.learned ? 'text-success' : 'text-muted-foreground')}>
          {card.learned ? '기억했어요' : '기억한 카드로 표시'}
        </span>
      </button>
    </div>
  );
});

SetCardPreviewItem.displayName = 'SetCardPreviewItem';
