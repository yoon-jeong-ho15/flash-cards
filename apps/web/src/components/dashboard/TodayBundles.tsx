import React, { useMemo } from 'react';
import { Check, Play, Plus, RotateCcw } from 'lucide-react';
import {
  TODAY_BUNDLE_LABEL,
  todayFolders,
  type MoreKind,
  type TodayBlock,
  type TodayBlockKey,
  type TodayBundleKind,
  type ViewMode,
} from '@flashcards/types';
import { useTodayPicks } from '../../hooks/useTodayPicks';
import { useExamPlan } from '../../hooks/useExamPlan';
import { useScreenNow } from '../../hooks/useScreenNow';
import { showAlert } from '../../lib/dialog';
import { ExamNotice } from './ExamNotice';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/** Every bundle starts straight in a quiz: 리스트 고르기 for `list`, 4지선다 for the others. */
export const todayStart = (group: string, bundle: TodayBundleKind): ViewMode => ({ type: 'today-quiz', group, bundle });

/** The color blocks of the today tab: iris for reviews, apricot for new cards. */
const TONES = {
  review: {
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
} as const satisfies Record<TodayBlockKey, object>;

/** Decorative circles in the panel's top right corner. */
const PanelShapes: React.FC<{ tone: TodayBlockKey }> = ({ tone }) => (
  <svg
    viewBox="0 0 100 100"
    aria-hidden="true"
    className="pointer-events-none absolute right-0 top-0 w-32 sm:w-44 lg:w-52"
  >
    {tone === 'review' ? (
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
  folder: string;
  block: TodayBlock;
  onStart: (bundle: TodayBundleKind) => void;
  onMore: (kind: MoreKind) => void;
}

/** One block of a folder: how many cards are left, a button per quiz, and "더 풀기" once it is done. */
const TodayPanel: React.FC<TodayPanelProps> = ({ folder, block, onStart, onMore }) => {
  const { key: tone, title, total, left, done, status, note, bundles, more } = block;
  const { panel, muted, track, bar, button, again } = TONES[tone];
  return (
    <section
      aria-label={`${folder} ${title}`}
      className={cn(
        'relative isolate flex flex-col justify-between gap-2 overflow-hidden rounded-sheet p-3.5 sm:grid sm:grid-cols-[2fr_3fr] sm:content-between sm:gap-x-6 sm:gap-y-4 sm:p-6 lg:px-8',
        panel
      )}
    >
      <PanelShapes tone={tone} />
      <div className="relative flex flex-col gap-1">
        <h3 className="text-lg font-bold tracking-[-0.4px] sm:text-xl">{title}</h3>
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
            {status}
          </p>
        </div>
        {note && <p className={cn('break-keep text-sm sm:text-[15px]', muted)}>{note}</p>}
      </div>
      <div
        role="progressbar"
        aria-label={`${folder} ${title} 진행`}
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
      <div className="relative flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-2.5 sm:self-end">
        {bundles.map(({ kind, label, action, done: bundleDone }) => {
          const Icon = bundleDone ? RotateCcw : Play;
          return (
            <button
              key={kind}
              type="button"
              onClick={() => onStart(kind)}
              aria-label={`${folder} ${TODAY_BUNDLE_LABEL[kind]} ${action}`}
              className={cn(
                'flex min-h-11 items-center gap-3 rounded-2xl px-4 text-left text-base font-bold sm:min-h-[52px] sm:flex-1 sm:px-5 transition-[opacity,transform] hover:opacity-90 active:scale-[0.98]',
                bundleDone ? again : button
              )}
            >
              <span className="min-w-0 flex-1 truncate">
                {label}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {action}
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
            </button>
          );
        })}
        {more && (
          <button
            type="button"
            onClick={() => onMore(more.kind)}
            aria-label={`${folder} ${TODAY_BUNDLE_LABEL[more.kind]} ${more.label}`}
            className={cn(
              'flex min-h-11 items-center justify-between gap-3 rounded-2xl px-4 text-left text-base font-bold transition-[opacity,transform] hover:opacity-90 active:scale-[0.98] sm:min-h-[52px] sm:basis-full sm:px-5',
              button
            )}
          >
            {more.label}
            <Plus className="h-5 w-5 shrink-0" aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
};

interface TodayBundlesProps {
  onStart: (view: ViewMode) => void;
  onOpenExamSettings: () => void;
}

/** The whole today tab: the exam countdown, then each folder's reviews and new cards. */
export const TodayBundles: React.FC<TodayBundlesProps> = ({ onStart, onOpenExamSettings }) => {
  const { picks, groups, addMore } = useTodayPicks();
  const { plan } = useExamPlan();
  const now = useScreenNow();
  const folders = useMemo(() => (picks ? todayFolders(picks, groups, plan, now) : []), [picks, groups, plan, now]);

  if (!picks)
    return (
      <div aria-hidden="true" className="grid gap-2 sm:gap-4">
        {[0, 1].map((i) => <Skeleton key={i} className="min-h-[160px] rounded-sheet" />)}
      </div>
    );

  const startMore = (group: string, kind: MoreKind) => {
    const result = addMore(group, kind);
    if (result === 'ready') onStart(todayStart(group, kind));
    else if (result === 'failed') void showAlert('브라우저 저장 공간을 확인해 주세요.', { title: '카드를 더 가져오지 못했어요' });
  };

  return (
    <>
      <ExamNotice picks={picks} plan={plan} onOpenSettings={onOpenExamSettings} />
      {folders.length === 0 && (
        <p className="surface break-keep p-5 text-[15px] leading-6 text-muted-foreground">오늘 볼 카드가 없어요. 폴더 설정에서 하루 장수를 확인해 보세요.</p>
      )}
      <div className="flex flex-col gap-6 sm:gap-8">
        {folders.map(({ key, title, blocks }) => (
          <section key={key} aria-label={title} className="flex flex-col gap-2 sm:gap-3">
            <h2 className="text-h2 break-words">{title}</h2>
            {blocks.map((block) => (
              <TodayPanel
                key={block.key}
                folder={title}
                block={block}
                onStart={(bundle) => onStart(todayStart(key, bundle))}
                onMore={(kind) => startMore(key, kind)}
              />
            ))}
          </section>
        ))}
      </div>
    </>
  );
};
