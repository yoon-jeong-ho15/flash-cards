import React from 'react';
import { Check, Play, RotateCcw } from 'lucide-react';
import {
  TODAY_BUNDLE_LABEL,
  effectiveMemory,
  todayProgress,
  type TodayBundleKind,
  type ViewMode,
} from '@flashcards/types';
import { useTodayPicks } from '../../hooks/useTodayPicks';
import { useActiveLibrary } from '../../hooks/useActiveLibrary';
import { ExamNotice } from './ExamNotice';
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

/** The reviews in the first row; weak cards have their own. */
const MAIN_REVIEWS = ['choice', 'list'] as const;

const QUIZ_NAME: Record<TodayBundleKind, string> = { choice: '4지선다', list: '리스트 고르기', weak: '4지선다', new: '4지선다' };

/** The color blocks of the today tab: iris for reviews, pale iris for weak cards, apricot for new cards. */
const TONES = {
  hero: {
    panel: 'bg-hero text-hero-foreground',
    muted: 'text-hero-muted',
    track: 'bg-hero-track',
    bar: 'bg-hero-bar',
    button: 'bg-hero-button text-hero-button-foreground focus-visible:outline-hero-foreground',
    again: 'bg-hero-track text-hero-foreground focus-visible:outline-hero-foreground',
  },
  weak: {
    panel: 'bg-weak text-weak-foreground',
    muted: 'text-weak-muted',
    track: 'bg-weak-track',
    bar: 'bg-weak-bar',
    button: 'bg-weak-button text-weak-button-foreground focus-visible:outline-weak-foreground',
    again: 'bg-weak-track text-weak-foreground focus-visible:outline-weak-foreground',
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
    className="pointer-events-none absolute right-0 top-0 w-32 sm:w-44 lg:w-52"
  >
    {tone === 'hero' ? (
      <>
          <circle cx="75" cy="25" r="60" className="fill-hero-shape-1" />
          <circle cx="75" cy="25" r="36" className="fill-hero-shape-2" />
          <circle cx="75" cy="25" r="15" className="fill-hero-shape-3" />
      </>
    ) : tone === 'weak' ? (
      <>
        <circle cx="70" cy="0" r="62" className="fill-weak-shape-1" />
        <circle cx="100" cy="30" r="38" className="fill-weak-shape-2" />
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

/** One row of the today tab: how many cards are left, and a button per quiz. */
const TodayPanel: React.FC<TodayPanelProps> = ({ title, tone, bundles, empty, onStart }) => {
  const total = bundles.reduce((sum, bundle) => sum + bundle.total, 0);
  const left = bundles.reduce((sum, bundle) => sum + bundle.left, 0);
  const done = total > 0 && bundles.every((bundle) => bundle.done);
  const { panel, muted, track, bar, button, again } = TONES[tone];
  return (
    <section
      aria-label={title}
      className={cn(
        'relative isolate flex flex-col justify-between gap-2 overflow-hidden rounded-sheet p-3.5 sm:grid sm:grid-cols-[2fr_3fr] sm:content-between sm:gap-x-6 sm:gap-y-4 sm:p-6 lg:px-8',
        panel
      )}
    >
      <PanelShapes tone={tone} />
      <div className="relative flex flex-col gap-1">
        <h2 className="text-lg font-bold tracking-[-0.4px] sm:text-xl">{title}</h2>
        {total === 0 ? (
          <p className={cn('max-w-[75%] break-keep text-[15px] leading-6', muted)}>{empty}</p>
        ) : (
          <div className="flex flex-wrap items-baseline gap-x-3">
            {done ? (
              <p className="flex items-center gap-2 text-[32px] font-bold leading-[38px] tracking-[-1px] sm:text-5xl">
                <Check className="h-8 w-8 sm:h-10 sm:w-10" strokeWidth={3} aria-hidden="true" />
                완료
              </p>
            ) : (
              <p className="flex items-baseline gap-1 font-bold">
                <span className="text-[38px] leading-none tracking-[-2px] sm:text-6xl">{left}</span>
                <span className="text-xl sm:text-2xl">장</span>
              </p>
            )}
            <p className={cn('text-sm sm:text-[15px]', muted)}>
              {done
                ? `${total}장을 모두 풀었어요`
                : left < total
                  ? `${total}장 중 ${total - left}장을 풀었어요`
                  : '아직 시작하지 않았어요'}
            </p>
          </div>
        )}
      </div>
      {total > 0 && (
        <div
          role="progressbar"
          aria-label={`${title} 진행`}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={total - left}
          className={cn('relative h-2 shrink-0 overflow-hidden rounded-full sm:order-last sm:col-span-2', track)}
        >
          <div
            className={cn('h-full rounded-full', bar)}
            style={{ width: `${((total - left) / total) * 100}%` }}
          />
        </div>
      )}
      {bundles.length > 0 && (
        <div className="relative flex flex-col gap-2 sm:flex-row sm:gap-2.5 sm:self-end">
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
                  'flex min-h-11 items-center gap-3 rounded-2xl px-4 text-left text-base font-bold sm:min-h-[52px] sm:flex-1 sm:px-5 transition-[opacity,transform] hover:opacity-90 active:scale-[0.98]',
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

interface TodayBundlesProps {
  onStart: (view: ViewMode) => void;
  onOpenExamSettings: () => void;
}

/** The whole today tab: the exam notice, then reviews, weak cards and new cards in three rows filling the screen. */
export const TodayBundles: React.FC<TodayBundlesProps> = ({ onStart, onOpenExamSettings }) => {
  const { picks } = useTodayPicks();
  const { cards } = useActiveLibrary();
  const grid = 'grid flex-1 gap-2 sm:gap-4';

  if (!picks)
    return (
      <div aria-hidden="true" className={grid}>
        {[0, 1, 2].map((i) => <Skeleton key={i} className="min-h-[160px] rounded-sheet" />)}
      </div>
    );
  const bundle = (kind: TodayBundleKind): Bundle => ({ kind, ...todayProgress(picks, kind, cards) });
  const hasCards = ({ total }: Bundle) => total > 0;

  return (
    <>
    <ExamNotice picks={picks} cards={cards} onOpenSettings={onOpenExamSettings} />
    <div className={grid}>
      <TodayPanel
        title="오늘의 복습"
        tone="hero"
        bundles={MAIN_REVIEWS.map(bundle).filter(hasCards)}
        empty={
          cards.some((card) => effectiveMemory(card) !== undefined)
            ? '오늘 복습할 카드가 없어요'
            : '퀴즈를 풀면 복습 일정이 생겨요'
        }
        onStart={onStart}
      />
      <TodayPanel
        title={TODAY_BUNDLE_LABEL.weak}
        tone="weak"
        bundles={[bundle('weak')].filter(hasCards)}
        empty="오늘 복습할 약점 카드가 없어요"
        onStart={onStart}
      />
      <TodayPanel
        title="오늘의 새 카드"
        tone="fresh"
        bundles={[bundle('new')].filter(hasCards)}
        empty={picks.rule?.sprintExam ? '시험 전까지는 복습에 집중해요' : '모든 카드를 한 번씩 풀었어요'}
        onStart={onStart}
      />
    </div>
    </>
  );
};
