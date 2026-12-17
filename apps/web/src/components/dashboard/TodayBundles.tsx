import React from 'react';
import { Check, History, Play, RotateCcw, Sparkles, Target, Trophy, type LucideIcon } from 'lucide-react';
import {
  TODAY_BUNDLES,
  TODAY_BUNDLE_LABEL,
  TODAY_BUNDLE_METHOD,
  liveBundleIds,
  type TodayBundleKind,
  type ViewMode,
} from '@flashcards/types';
import { useTodayPicks } from '../../hooks/useTodayPicks';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const LOOK: Record<TodayBundleKind, { icon: LucideIcon; tint: string }> = {
  weak: { icon: Target, tint: 'bg-destructive-soft text-destructive' },
  stale: { icon: History, tint: 'bg-caution-soft text-caution' },
  new: { icon: Sparkles, tint: 'bg-accent text-primary' },
  polish: { icon: Trophy, tint: 'bg-success-soft text-success' },
};

/** Where a bundle starts: weak and new cards are studied first, stale cards are quizzed, polish uses the list quiz. */
export const todayStart = (bundle: TodayBundleKind): ViewMode =>
  bundle === 'weak' || bundle === 'new'
    ? { type: 'today-study', bundle }
    : { type: 'today-quiz', bundle, mode: bundle === 'polish' ? 'list' : undefined };

/** Today's bundles on the today tab; nothing when every bundle is empty. */
export const TodayBundles: React.FC<{ onStart: (view: ViewMode) => void }> = ({ onStart }) => {
  const { picks } = useTodayPicks();
  const cards = useFlashcardStore((state) => state.cards);

  if (!picks)
    return (
      <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2">
        {[0, 1].map((i) => <Skeleton key={i} className="h-[132px] rounded-card" />)}
      </div>
    );
  const bundles = TODAY_BUNDLES.map((kind) => ({ kind, count: liveBundleIds(picks, kind, cards).length })).filter(
    (bundle) => bundle.count > 0
  );
  if (!bundles.length) return null;

  return (
    <section aria-label="오늘의 카드 묶음" className="grid gap-3 sm:grid-cols-2">
      {bundles.map(({ kind, count }) => {
        const done = picks.done.includes(kind);
        const { icon: Icon, tint } = LOOK[kind];
        return (
          <div key={kind} className="surface flex flex-col gap-3.5 p-4">
            <div className="flex items-start gap-3">
              <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl', tint)}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <h2 className="text-[15px] font-bold leading-[22px]">{TODAY_BUNDLE_LABEL[kind]}</h2>
                <p className="text-[13px] leading-5 text-muted-foreground">
                  {count}장 · {TODAY_BUNDLE_METHOD[kind]}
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
              aria-label={`${TODAY_BUNDLE_LABEL[kind]} ${done ? '다시 하기' : '시작'}`}
              className={cn(
                'flex min-h-11 items-center justify-center gap-1.5 rounded-control text-[15px] font-bold transition-[opacity,transform] active:scale-[0.98]',
                done ? 'bg-muted text-foreground hover:opacity-80' : 'bg-primary text-primary-foreground hover:opacity-90'
              )}
            >
              {done ? <RotateCcw className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
              {done ? '다시 하기' : '시작'}
            </button>
          </div>
        );
      })}
    </section>
  );
};
