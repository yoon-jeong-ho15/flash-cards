import React, { useMemo } from 'react';
import { Check, Folder, Play, Plus, Repeat2, RotateCcw, Sparkles, type LucideIcon } from 'lucide-react';
import {
  TODAY_BUNDLE_LABEL,
  todayFolders,
  type MoreKind,
  type TodayBlock,
  type TodayBlockKey,
  type TodayBundleKind,
  type TodayFolder,
  type ViewMode,
} from '@flashcards/types';
import { folderTones, NEUTRAL_TONE, type FolderTone } from '@flashcards/shared';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { useTodayPicks } from '../../hooks/useTodayPicks';
import { useScreenNow } from '../../hooks/useScreenNow';
import { showAlert } from '../../lib/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/** Every bundle starts straight in a quiz: 항목 모두 고르기 for `list`, 4지선다 for the others. */
export const todayStart = (group: string, bundle: TodayBundleKind): ViewMode => ({ type: 'today-quiz', group, bundle });

const BLOCK_ICON = { review: Repeat2, fresh: Sparkles } as const satisfies Record<TodayBlockKey, LucideIcon>;

const BUTTON =
  'flex min-h-11 w-full items-center gap-3 rounded-control px-4 text-left text-[15px] font-bold transition-[opacity,transform] hover:opacity-90 active:scale-[0.98] focus-visible:outline-tone';

interface TodayPanelProps {
  folder: string;
  block: TodayBlock;
  onStart: (bundle: TodayBundleKind) => void;
  onMore: (kind: MoreKind) => void;
}

/** One block of a folder: how many cards are left, a button per quiz, and "더 풀기" once it is done. */
const TodayPanel: React.FC<TodayPanelProps> = ({ folder, block, onStart, onMore }) => {
  const { key, title, total, left, done, status, note, bundles, more } = block;
  const BlockIcon = BLOCK_ICON[key];
  return (
    <section aria-label={`${folder} ${title}`} className="flex flex-col gap-3 rounded-[20px] bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-[15px] font-bold leading-6">
            <BlockIcon className="h-[18px] w-[18px] text-tone" aria-hidden="true" />
            {title}
          </h3>
          <p className="break-keep text-[13px] leading-5 text-muted-foreground">{status}</p>
          {note && <p className="break-keep text-[13px] leading-5 text-muted-foreground">{note}</p>}
        </div>
        {done ? (
          <p className="flex shrink-0 items-center gap-1 text-lg font-bold leading-8 text-tone">
            <Check className="h-5 w-5" strokeWidth={3} aria-hidden="true" />
            완료
          </p>
        ) : (
          <p className="shrink-0 text-[32px] font-bold leading-8 tracking-[-1px] tabular-nums">
            {left}
            <span className="ml-0.5 text-base tracking-normal">장</span>
          </p>
        )}
      </div>
      <div
        role="progressbar"
        aria-label={`${folder} ${title} 진행`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={total - left}
        className="mt-auto h-1.5 shrink-0 overflow-hidden rounded-full bg-tone-track"
      >
        <div className="h-full rounded-full bg-tone" style={{ width: `${((total - left) / total) * 100}%` }} />
      </div>
      <div className="flex flex-col gap-2">
        {bundles.map(({ kind, label, action, done: bundleDone }) => {
          const Icon = bundleDone ? RotateCcw : Play;
          return (
            <button
              key={kind}
              type="button"
              onClick={() => onStart(kind)}
              aria-label={`${folder} ${TODAY_BUNDLE_LABEL[kind]} ${action}`}
              className={cn(BUTTON, bundleDone ? 'bg-tone-tint text-tone' : 'bg-tone text-tone-foreground')}
            >
              <span className="min-w-0 flex-1 truncate">{label}</span>
              <span className="flex shrink-0 items-center gap-2">
                {action}
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
            </button>
          );
        })}
        {more && (
          <button
            type="button"
            onClick={() => onMore(more.kind)}
            aria-label={`${folder} ${TODAY_BUNDLE_LABEL[more.kind]} ${more.label}`}
            className={cn(BUTTON, 'justify-between bg-tone text-tone-foreground')}
          >
            {more.label}
            <Plus className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
};

interface FolderSectionProps extends Omit<TodayPanelProps, 'folder' | 'block'> {
  folder: TodayFolder;
  tone: FolderTone;
}

/** A folder's whole day on one surface in the folder's color, so it never blends into the next folder. */
const FolderSection: React.FC<FolderSectionProps> = ({ folder: { title, blocks }, tone, onStart, onMore }) => {
  const left = blocks.reduce((sum, block) => sum + block.left, 0);
  return (
    <section data-tone={tone} aria-label={title} className="flex flex-col gap-3 rounded-sheet bg-tone-tint p-3 sm:gap-4 sm:p-5">
      <div className="flex items-center gap-3 px-1 pt-1 sm:px-0 sm:pt-0">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-tone text-tone-foreground">
          <Folder className="h-5 w-5" />
        </span>
        <h2 className="min-w-0 flex-1 break-words text-xl font-bold leading-7 tracking-[-0.4px]">{title}</h2>
        <p className="shrink-0 text-sm font-bold text-tone">{left ? `${left}장 남음` : '오늘 완료'}</p>
      </div>
      <div className={cn('grid gap-2 sm:gap-3', blocks.length > 1 && 'md:grid-cols-2')}>
        {blocks.map((block) => (
          <TodayPanel key={block.key} folder={title} block={block} onStart={onStart} onMore={onMore} />
        ))}
      </div>
    </section>
  );
};

interface TodayBundlesProps {
  onStart: (view: ViewMode) => void;
}

/** The whole today tab: each folder's reviews and new cards. */
export const TodayBundles: React.FC<TodayBundlesProps> = ({ onStart }) => {
  const { picks, groups, addMore } = useTodayPicks();
  const now = useScreenNow();
  // Archived folders count too, so archiving one does not recolor the rest.
  const allFolders = useFlashcardStore((state) => state.folders);
  const tones = useMemo(() => folderTones(allFolders), [allFolders]);
  const folders = useMemo(() => (picks ? todayFolders(picks, groups, now) : []), [picks, groups, now]);

  if (!picks)
    return (
      <div aria-hidden="true" className="flex flex-col gap-4 sm:gap-6">
        {[0, 1].map((i) => <Skeleton key={i} className="min-h-[240px] rounded-sheet" />)}
      </div>
    );

  const startMore = (group: string, kind: MoreKind) => {
    const result = addMore(group, kind);
    if (result === 'ready') onStart(todayStart(group, kind));
    else if (result === 'failed') void showAlert('브라우저 저장 공간을 확인해 주세요.', { title: '카드를 더 가져오지 못했어요' });
  };

  return (
    <>
      {folders.length === 0 && (
        <p className="surface break-keep p-5 text-[15px] leading-6 text-muted-foreground">오늘 볼 카드가 없어요. 폴더 설정에서 하루 장수를 확인해 보세요.</p>
      )}
      <div className="flex flex-col gap-4 sm:gap-6">
        {folders.map((folder) => (
          <FolderSection
            key={folder.key}
            folder={folder}
            tone={tones.get(folder.key) ?? NEUTRAL_TONE}
            onStart={(bundle) => onStart(todayStart(folder.key, bundle))}
            onMore={(kind) => startMore(folder.key, kind)}
          />
        ))}
      </div>
    </>
  );
};
