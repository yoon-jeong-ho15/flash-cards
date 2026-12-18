import React from 'react';
import { Check, ListChecks, ListTodo, Play, RotateCcw, Sparkles, type LucideIcon } from 'lucide-react';
import {
  REVIEW_BUNDLES,
  TODAY_BUNDLE_LABEL,
  effectiveMemory,
  todayProgress,
  type TodayBundleKind,
  type ViewMode,
} from '@flashcards/types';
import { useTodayPicks } from '../../hooks/useTodayPicks';
import { useActiveLibrary } from '../../hooks/useActiveLibrary';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const LOOK: Record<TodayBundleKind, { icon: LucideIcon; tint: string }> = {
  choice: { icon: ListTodo, tint: 'bg-accent text-primary' },
  list: { icon: ListChecks, tint: 'bg-success-soft text-success' },
  new: { icon: Sparkles, tint: 'bg-accent text-primary' },
};

/** Every bundle starts straight in a quiz: 리스트 고르기 for `list`, 4지선다 for the others. */
export const todayStart = (bundle: TodayBundleKind): ViewMode => ({ type: 'today-quiz', bundle });

interface BundleCardProps {
  kind: TodayBundleKind;
  total: number;
  /** Cards not answered yet today. */
  left: number;
  done: boolean;
  onStart: (view: ViewMode) => void;
}

const BundleCard: React.FC<BundleCardProps> = ({ kind, total, left, done, onStart }) => {
  const { icon: Icon, tint } = LOOK[kind];
  const started = !done && left < total;
  const action = done ? '다시 하기' : started ? '이어서 하기' : '시작';
  return (
    <div className="surface flex flex-col gap-3.5 p-4">
      <div className="flex items-start gap-3">
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl', tint)}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="text-[15px] font-bold leading-[22px]">{TODAY_BUNDLE_LABEL[kind]}</h3>
          <p className="text-[13px] leading-5 text-muted-foreground">
            {started ? `${total}장 중 ${left}장 남음` : `${total}장`}
            {kind === 'new' && ' · 4지선다'}
          </p>
        </div>
        {done && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
            <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
            완료
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={() => onStart(todayStart(kind))}
        aria-label={`${TODAY_BUNDLE_LABEL[kind]} ${action}`}
        className={cn(
          'flex min-h-11 items-center justify-center gap-1.5 rounded-control text-[15px] font-bold transition-[opacity,transform] active:scale-[0.98]',
          done ? 'bg-muted text-foreground hover:opacity-80' : 'bg-primary text-primary-foreground hover:opacity-90'
        )}
      >
        {done ? <RotateCcw className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
        {action}
      </button>
    </div>
  );
};

/** Today's review bundles and suggested new cards on the today tab. */
export const TodayBundles: React.FC<{ onStart: (view: ViewMode) => void }> = ({ onStart }) => {
  const { picks } = useTodayPicks();
  const { cards } = useActiveLibrary();

  if (!picks)
    return (
      <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2">
        {[0, 1].map((i) => <Skeleton key={i} className="h-[132px] rounded-card" />)}
      </div>
    );
  const reviews = REVIEW_BUNDLES.map((kind) => ({ kind, ...todayProgress(picks, kind, cards) })).filter(
    (bundle) => bundle.total > 0
  );
  const fresh = todayProgress(picks, 'new', cards);

  return (
    <>
      <section aria-label="오늘 복습할 카드" className="flex flex-col gap-3">
        <h2 className="text-h2">오늘 복습할 카드</h2>
        {reviews.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {reviews.map((bundle) => (
              <BundleCard key={bundle.kind} {...bundle} onStart={onStart} />
            ))}
          </div>
        ) : (
          <p className="surface p-4 text-[14px] leading-6 text-muted-foreground">
            {cards.some((card) => effectiveMemory(card) !== undefined)
              ? '오늘 복습을 모두 마쳤어요'
              : '퀴즈를 풀면 복습 일정이 생겨요'}
          </p>
        )}
      </section>
      {fresh.total > 0 && (
        <section aria-label="오늘의 새 카드" className="flex flex-col gap-3">
          <h2 className="text-h2">새로 시작할 카드</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <BundleCard kind="new" {...fresh} onStart={onStart} />
          </div>
        </section>
      )}
    </>
  );
};
