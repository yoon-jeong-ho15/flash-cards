import type { Card } from '../../types';
import { RichTextViewer } from '../editor/RichTextViewer';
import { ImageWithSkeleton } from '../common/ImageWithSkeleton';
import { cn } from '@/lib/utils';
import { QuizCardEdit } from './QuizCardEdit';

interface QuizQuestionCardProps {
  card: Card;
  /** The side shown as the question. */
  side: 'front' | 'back';
  /** An answered question's card can be edited; before that, editing would show the answer. */
  answered: boolean;
  /** How many items to pick, shown next to the tag. */
  itemCount?: number;
  /** How many times the card was forgotten, shown next to the tag. */
  lapses?: number;
}

/** The question of a quiz: one side of the card. The front, being short, leaves more room for the choices. */
export function QuizQuestionCard({ card, side, answered, itemCount, lapses }: QuizQuestionCardProps) {
  const isFront = side === 'front';
  const image = isFront ? card.frontImageUrl : card.backImageUrl || card.imageUrl;
  return (
    <section
      aria-label="문제"
      className={cn(
        'flex flex-col rounded-sheet border border-[color:var(--surface-border)] bg-card p-[22px] shadow-[0_2px_4px_rgb(23_23_28/0.04),0_16px_40px_rgb(23_23_28/0.06)] dark:shadow-none',
        isFront ? 'max-h-[32vh] min-h-[120px]' : 'max-h-[40vh] min-h-[140px]'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            'rounded-[9px] px-[13px] py-1.5 text-[11px] font-bold',
            isFront ? 'bg-accent text-primary' : 'bg-success-soft text-success'
          )}
        >
          {isFront ? '앞면' : '뜻'}
        </span>
        <div className="flex items-center gap-2">
          {itemCount !== undefined && (
            <span className="rounded-full bg-foreground px-3 py-1 text-[13px] font-bold tabular-nums text-background">
              ({itemCount})
            </span>
          )}
          {lapses !== undefined && (
            <span className="text-[13px] font-semibold tabular-nums text-warm">{lapses}번 잊음</span>
          )}
          {answered && <QuizCardEdit key={card.id} card={card} />}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-1 pt-3">
        <div className="my-auto w-full">
          {image && (
            <ImageWithSkeleton
              src={image}
              alt={isFront ? '카드 앞면 이미지' : '카드 설명 이미지'}
              containerClassName={cn(
                'mx-auto mb-3 flex min-h-[80px] w-full items-center justify-center overflow-hidden rounded-control bg-muted',
                isFront ? 'max-h-[140px]' : 'max-h-[160px]'
              )}
              className={cn('mx-auto object-contain', isFront ? 'max-h-[140px]' : 'max-h-[160px]')}
            />
          )}
          <RichTextViewer
            html={isFront ? card.termRichText : card.definitionRichText}
            textSize="lg"
            className={cn('text-center leading-relaxed', isFront && 'font-semibold')}
          />
        </div>
      </div>
    </section>
  );
}
