import { examNotice, type ExamNotice, type ExamPlan } from './examPlan.ts';
import { effectiveMemory } from './memory.ts';
import type { Card } from './models.ts';
import { TODAY_BUNDLE_LABEL, reviewBacklog, todayProgress, type ReviewPicks, type TodayBundleKind } from './today.ts';

/** One bundle's button on the today tab. */
export interface TodayRowBundle {
  kind: TodayBundleKind;
  done: boolean;
  /** Which quiz the bundle runs and how many cards it asks. */
  label: string;
  action: string;
}

export type TodayRowKey = 'review' | 'weak' | 'fresh';

/** One row of the today tab: how many cards are left, and a button per quiz. */
export interface TodayRow {
  key: TodayRowKey;
  title: string;
  total: number;
  /** Cards not answered yet today. */
  left: number;
  done: boolean;
  /** How far the row is, or why it is empty. */
  status: string;
  /** Only bundles that have cards. */
  bundles: TodayRowBundle[];
}

const QUIZ_NAME: Record<TodayBundleKind, string> = { choice: '4지선다', list: '리스트 고르기', weak: '4지선다', new: '4지선다' };

function todayRow(
  key: TodayRowKey,
  title: string,
  kinds: TodayBundleKind[],
  empty: string,
  picks: ReviewPicks,
  cards: Card[]
): TodayRow {
  const bundles = kinds
    .map((kind) => ({ kind, ...todayProgress(picks, kind, cards) }))
    .filter((bundle) => bundle.total > 0);
  const total = bundles.reduce((sum, bundle) => sum + bundle.total, 0);
  const left = bundles.reduce((sum, bundle) => sum + bundle.left, 0);
  const done = total > 0 && bundles.every((bundle) => bundle.done);
  let status = '아직 시작하지 않았어요';
  if (total === 0) status = empty;
  else if (done) status = `${total}장을 모두 풀었어요`;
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
  };
}

/** The today tab's rows: reviews, weak cards and new cards. */
export function todayRows(picks: ReviewPicks, cards: Card[]): TodayRow[] {
  const noReviews = cards.some((card) => effectiveMemory(card) !== undefined)
    ? '오늘 복습할 카드가 없어요'
    : '퀴즈를 풀면 복습 일정이 생겨요';
  const noNewCards = picks.rule?.sprintExam ? '시험 전까지는 복습에 집중해요' : '모든 카드를 한 번씩 풀었어요';
  return [
    todayRow('review', '오늘의 복습', ['choice', 'list'], noReviews, picks, cards),
    todayRow('weak', TODAY_BUNDLE_LABEL.weak, ['weak'], '오늘 복습할 약점 카드가 없어요', picks, cards),
    todayRow('fresh', TODAY_BUNDLE_LABEL.new, ['new'], noNewCards, picks, cards),
  ];
}

/** The exam notice for today's picks, with the number of overdue reviews it speaks of. */
export function todayExamNotice(plan: ExamPlan, picks: ReviewPicks, cards: Card[]): ExamNotice & { backlog: number } {
  const today = new Set(picks.bundles.new);
  const unseen = cards.filter((card) => !effectiveMemory(card));
  const backlog = reviewBacklog(cards, picks);
  const notice = examNotice({
    plan,
    day: picks.day,
    rule: picks.rule,
    newLeft: unseen.length,
    newToday: unseen.filter((card) => today.has(card.id)).length,
    backlog,
  });
  return { ...notice, backlog };
}
