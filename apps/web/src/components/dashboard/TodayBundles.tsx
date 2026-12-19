import React from 'react';
import { Check, Play, RotateCcw } from 'lucide-react';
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

/** Every bundle starts straight in a quiz: 리스트 고르기 for `list`, 4지선다 for the others. */
export const todayStart = (bundle: TodayBundleKind): ViewMode => ({ type: 'today-quiz', bundle });

interface Bundle {
  kind: TodayBundleKind;
  total: number;
  /** Cards not answered yet today. */
  left: number;
  done: boolean;
}

const QUIZ_NAME: Record<TodayBundleKind, string> = { choice: '4지선다', list: '리스트 고르기', new: '4지선다' };

/** The two color blocks of the today tab: iris for reviews, apricot for new cards. */
const TONES = {
  hero: {
    panel: 'bg-hero text-hero-foreground',
    muted: 'text-hero-muted',
    track: 'bg-hero-track',
    bar: 'bg-hero-bar',
    button: 'bg-hero-button text-hero-button-foreground focus-visible:outline-hero-foreground',
    again: 'bg-hero-track text-hero-foreground focus-visible:outline-hero-foreground',
  },
  fresh: {
    panel: 'bg-fresh text-fresh-foreground',
    muted: 'text-fresh-muted',
    track: 'bg-fresh-track',
    bar: 'bg-fresh-bar',
    button: 'bg-fresh-button text-fresh-button-foreground focus-visible:outline-fresh-foreground',
    again: 'bg-fresh-track text-fresh-foreground focus-visible:outline-fresh-foreground',
  },
} as const;
type Tone = keyof typeof TONES;

/** Decorative circles in the panel's top right corner. */
const PanelShapes: React.FC<{ tone: Tone }> = ({ tone }) => (
  <svg
    viewBox="0 0 100 100"
    aria-hidden="true"
    className="pointer-events-none absolute right-0 top-0 w-44 sm:w-64 xl:w-80"
  >
    {tone === 'hero' ? (
      <>
        <circle cx="75" cy="25" r="60" className="fill-hero-shape-1" />
        <circle cx="75" cy="25" r="36" className="fill-hero-shape-2" />
        <circle cx="75" cy="25" r="15" className="fill-hero-shape-3" />
      </>
    ) : (
      <>
        <circle cx="100" cy="0" r="90" className="fill-fresh-shape-1" />
        <circle cx="100" cy="0" r="50" className="fill-fresh-shape-2" />
      </>
    )}
  </svg>
);

interface TodayPanelProps {
  title: string;
  tone: Tone;
  bundles: Bundle[];
  /** Shown instead of the count when there is nothing to do. */
  empty: string;
  onStart: (view: ViewMode) => void;
}

/** One of the two halves of the today tab: how many cards are left, and a button per quiz. */
const TodayPanel: React.FC<TodayPanelProps> = ({ title, tone, bundles, empty, onStart }) => {
  const total = bundles.reduce((sum, bundle) => sum + bundle.total, 0);
  const left = bundles.reduce((sum, bundle) => sum + bundle.left, 0);
  const done = total > 0 && bundles.every((bundle) => bundle.done);
  const { panel, muted, track, bar, button, again } = TONES[tone];
  return (
    <section
      aria-label={title}
      className={cn(
        'relative isolate flex flex-col gap-4 overflow-hidden rounded-sheet p-5 sm:gap-6 sm:p-8',
        panel
      )}
    >
      <PanelShapes tone={tone} />
      <h2 className="relative text-xl font-bold tracking-[-0.4px] sm:text-2xl">{title}</h2>
      <div className="relative flex flex-1 flex-col gap-2 lg:pt-4">
        {total === 0 ? (
          <p className={cn('max-w-[50%] break-keep text-lg leading-7', muted)}>{empty}</p>
        ) : done ? (
          <>
            <p className="flex items-center gap-3 text-4xl font-bold tracking-[-1px] sm:text-5xl">
              <Check className="h-10 w-10 sm:h-12 sm:w-12" strokeWidth={3} aria-hidden="true" />
              완료
            </p>
            <p className={cn('text-[15px]', muted)}>{total}장을 모두 풀었어요</p>
          </>
        ) : (
          <>
            <p className="flex items-baseline gap-1.5 font-bold">
              <span className="text-[72px] leading-none tracking-[-3px] sm:text-[112px] sm:tracking-[-5px] xl:text-[152px] xl:tracking-[-8px]">{left}</span>
              <span className="text-2xl xl:text-4xl">장</span>
            </p>
            <p className={cn('text-[15px]', muted)}>
              {left < total ? `${total}장 중 ${total - left}장을 풀었어요` : '아직 시작하지 않았어요'}
            </p>
          </>
        )}
      </div>
      {total > 0 && (
        <div
          role="progressbar"
          aria-label={`${title} 진행`}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={total - left}
          className={cn('relative h-2 shrink-0 overflow-hidden rounded-full', track)}
        >
          <div
            className={cn('h-full rounded-full', bar)}
            style={{ width: `${((total - left) / total) * 100}%` }}
          />
        </div>
      )}
      {bundles.length > 0 && (
        <div className="relative flex flex-col gap-2.5">
          {bundles.map(({ kind, ...bundle }) => {
            const action = bundle.done ? '다시 하기' : bundle.left < bundle.total ? '이어서 하기' : '시작';
            const Icon = bundle.done ? RotateCcw : Play;
            return (
              <button
                key={kind}
                type="button"
                onClick={() => onStart(todayStart(kind))}
                aria-label={`${TODAY_BUNDLE_LABEL[kind]} ${action}`}
                className={cn(
                  'flex min-h-14 items-center sm:min-h-[60px] gap-3 rounded-2xl px-5 text-left text-[17px] font-bold transition-[opacity,transform] hover:opacity-90 active:scale-[0.98]',
                  bundle.done ? again : button
                )}
              >
                <span className="min-w-0 flex-1 truncate">
                  {QUIZ_NAME[kind]} {bundle.done ? bundle.total : bundle.left}장
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {action}
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};

/** The whole today tab: today's reviews and today's new cards, filling the screen. */
export const TodayBundles: React.FC<{ onStart: (view: ViewMode) => void }> = ({ onStart }) => {
  const { picks } = useTodayPicks();
  const { cards } = useActiveLibrary();
  const grid = 'grid flex-1 gap-4 lg:grid-cols-2 lg:gap-5';

  if (!picks)
    return (
      <div aria-hidden="true" className={grid}>
        {[0, 1].map((i) => <Skeleton key={i} className="min-h-[300px] rounded-sheet" />)}
      </div>
    );
  const bundle = (kind: TodayBundleKind): Bundle => ({ kind, ...todayProgress(picks, kind, cards) });
  const hasCards = ({ total }: Bundle) => total > 0;

  return (
    <div className={grid}>
      <TodayPanel
        title="오늘의 복습"
        tone="hero"
        bundles={REVIEW_BUNDLES.map(bundle).filter(hasCards)}
        empty={
          cards.some((card) => effectiveMemory(card) !== undefined)
            ? '오늘 복습할 카드가 없어요'
            : '퀴즈를 풀면 복습 일정이 생겨요'
        }
        onStart={onStart}
      />
      <TodayPanel
        title="오늘의 새 카드"
        tone="fresh"
        bundles={[bundle('new')].filter(hasCards)}
        empty="모든 카드를 한 번씩 풀었어요"
        onStart={onStart}
      />
    </div>
  );
};
