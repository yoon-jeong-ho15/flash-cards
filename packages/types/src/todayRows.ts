import { addDays } from './day.ts';
import { daysLeft, type ExamPlan } from './examPlan.ts';
import { effectiveMemory } from './memory.ts';
import type { Card } from './models.ts';
import {
  nextMoreIds, todayProgress, type MoreKind, type TodayBundleKind, type TodayGroup, type TodayPicks,
} from './today.ts';

/** One bundle's button on the today tab. */
export interface TodayBlockBundle {
  kind: TodayBundleKind;
  done: boolean;
  /** Which quiz the bundle runs and how many cards it asks. */
  label: string;
  action: string;
}

/** The "더 풀기" button: a new batch, or the rest of the batch left halfway. */
export interface TodayMore {
  kind: MoreKind;
  label: string;
}

export type TodayBlockKey = 'review' | 'fresh';

/** One block of a folder on the today tab: how many cards are left, and a button per quiz. */
export interface TodayBlock {
  key: TodayBlockKey;
  title: string;
  total: number;
  /** Cards not answered yet today. */
  left: number;
  done: boolean;
  /** How far the block is. */
  status: string;
  /** When the folder's new cards run out. */
  note?: string;
  /** Only bundles that have cards. */
  bundles: TodayBlockBundle[];
  more?: TodayMore;
}

export interface TodayFolder {
  key: string;
  title: string;
  blocks: TodayBlock[];
}

const QUIZ_NAME: Record<TodayBundleKind, string> = {
  choice: '4지선다', list: '리스트 고르기', new: '4지선다', 'more-review': '4지선다', 'more-new': '4지선다',
};
const BLOCKS = {
  review: { title: '오늘의 복습', kinds: ['choice', 'list'], more: 'more-review' },
  fresh: { title: '오늘의 새 카드', kinds: ['new'], more: 'more-new' },
} as const satisfies Record<TodayBlockKey, { title: string; kinds: readonly TodayBundleKind[]; more: MoreKind }>;

function moreButton(
  picks: TodayPicks, group: TodayGroup, kind: MoreKind, baseDone: boolean, cards: Card[], now: number
): TodayMore | undefined {
  const { total, left } = todayProgress(picks, group.key, kind, cards);
  if (left > 0) return { kind, label: `추가 ${left}장 ${left < total ? '이어서 하기' : '시작'}` };
  if (!baseDone) return undefined;
  const count = nextMoreIds(picks, group, kind, now).length;
  return count ? { kind, label: `${count}장 더 풀기` } : undefined;
}

/** Undefined when the block has no cards today. */
function todayBlock(key: TodayBlockKey, picks: TodayPicks, group: TodayGroup, cards: Card[], now: number): TodayBlock | undefined {
  const { title, kinds, more } = BLOCKS[key];
  const bundles = kinds
    .map((kind) => ({ kind, ...todayProgress(picks, group.key, kind, cards) }))
    .filter((bundle) => bundle.total > 0);
  if (!bundles.length) return undefined;
  const total = bundles.reduce((sum, bundle) => sum + bundle.total, 0);
  const left = bundles.reduce((sum, bundle) => sum + bundle.left, 0);
  const done = bundles.every((bundle) => bundle.done);
  let status = '아직 시작하지 않았어요';
  if (done) status = `${total}장을 모두 풀었어요`;
  else if (left < total) status = `${total}장 중 ${total - left}장을 풀었어요`;
  return {
    key,
    title,
    total,
    left,
    done,
    status,
    bundles: bundles.map((bundle) => ({
      kind: bundle.kind,
      done: bundle.done,
      label: `${QUIZ_NAME[bundle.kind]} ${bundle.done ? bundle.total : bundle.left}장`,
      action: bundle.done ? '다시 하기' : bundle.left < bundle.total ? '이어서 하기' : '시작',
    })),
    more: moreButton(picks, group, more, done, cards, now),
  };
}

/** When the new cards run out at the folder's pace, or how many stay unseen until the day before the exam. */
function newCardOutlook(plan: ExamPlan, day: string, afterToday: number, perDay: number): string | undefined {
  if (afterToday <= 0) return '새 카드는 오늘 끝나요';
  if (perDay <= 0) return undefined;
  const left = daysLeft(plan, day);
  const unseen = left === undefined ? 0 : afterToday - Math.max(0, left - 1) * perDay;
  if (unseen > 0) return `이 속도면 시험 전까지 새 카드 ${unseen}장이 남아요`;
  const [, month, date] = addDays(day, Math.ceil(afterToday / perDay)).split('-').map(Number);
  return `새 카드는 ${month}월 ${date}일쯤 끝나요`;
}

/** The today tab: per folder a review block and a new-card block. Blocks without cards and empty folders are left out. */
export function todayFolders(picks: TodayPicks, groups: TodayGroup[], plan: ExamPlan, now: number): TodayFolder[] {
  // Every card, not the folder's own: a card moved to another folder today stays in its block.
  const cards = groups.flatMap((group) => group.cards);
  return groups
    .map((group) => {
      const review = todayBlock('review', picks, group, cards, now);
      const fresh = todayBlock('fresh', picks, group, cards, now);
      const unseen = group.cards.filter((card) => !effectiveMemory(card)).length;
      // Once every card has been seen, nothing is left to show or to add.
      const showFresh = fresh && (fresh.left > 0 || unseen > 0);
      const leftToday = (fresh?.left ?? 0) + todayProgress(picks, group.key, 'more-new', cards).left;
      return {
        key: group.key,
        title: group.title,
        blocks: [
          ...(review ? [review] : []),
          ...(showFresh ? [{ ...fresh, note: newCardOutlook(plan, picks.day, unseen - leftToday, group.newPerDay) }] : []),
        ],
      };
    })
    .filter((folder) => folder.blocks.length > 0);
}
