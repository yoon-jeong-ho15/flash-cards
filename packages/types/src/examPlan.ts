import { addDays, daysBetween, isDay } from './day.ts';

/** New cards suggested per day. */
export const DAILY_NEW_CARDS = 20;
/** New cards per day while the learner catches up on reviews. */
export const SLOW_NEW_CARDS = 10;
/** The sprint is the exam day and this many days before it. */
export const SPRINT_DAYS = 14;
/** Offer fewer new cards above this many waiting reviews. */
export const BACKLOG_ASK = 150;
/** Go back to the usual new cards at this many waiting reviews or fewer. */
export const BACKLOG_RESUME = 50;
/** How long "keep going" silences the offer. */
export const SLOW_ASK_PAUSE_DAYS = 7;

/** The learner's plan, kept per account on each device. It never touches a card's memory. */
export interface ExamPlan {
  examDate?: string;
  /** Fewer new cards until the waiting reviews are caught up. */
  slowNew?: boolean;
  /** Do not offer fewer new cards before this day. */
  slowAskAfter?: string;
}

/** How one day's cards were picked. Saved with the picks, so a plan change waits for the next day. */
export interface PickRule {
  newCards: number;
  /** The exam day a sprint picked for; missing on a normal day. */
  sprintExam?: string;
  /** The reviews were caught up this day, so `slowNew` ends. */
  resumed?: boolean;
}

/** Reads a stored plan; every invalid field is dropped. */
export function examPlanFromStored(value: unknown): ExamPlan {
  if (!value || typeof value !== 'object') return {};
  const { examDate, slowNew, slowAskAfter } = value as Record<string, unknown>;
  return {
    ...(isDay(examDate) && { examDate }),
    ...(slowNew === true && { slowNew }),
    ...(isDay(slowAskAfter) && { slowAskAfter }),
  };
}

export function isPickRule(value: unknown): value is PickRule {
  if (!value || typeof value !== 'object') return false;
  const { newCards, sprintExam, resumed } = value as Record<string, unknown>;
  return Number.isInteger(newCards) && (newCards as number) >= 0 &&
    (sprintExam === undefined || isDay(sprintExam)) &&
    (resumed === undefined || typeof resumed === 'boolean');
}

/** Days left until the exam; undefined without an exam or after it. */
function daysLeft(plan: ExamPlan, day: string): number | undefined {
  if (!plan.examDate) return undefined;
  const left = daysBetween(day, plan.examDate);
  return left >= 0 ? left : undefined;
}

export function isSprint(plan: ExamPlan, day: string): boolean {
  const left = daysLeft(plan, day);
  return left !== undefined && left <= SPRINT_DAYS;
}

/** Why a typed exam date cannot be saved, or null when it can. */
export function examDateError(date: string, today: string): string | null {
  if (!isDay(date)) return '없는 날짜예요. 다시 확인해 주세요.';
  return date < today ? '오늘이나 이후 날짜를 입력해 주세요.' : null;
}

export interface ExamNoticeInput {
  plan: ExamPlan;
  /** The day of today's picks. */
  day: string;
  rule?: PickRule;
  /** Cards without memory. */
  newLeft: number;
  /** Of those, the ones in today's picks. */
  newToday: number;
  /** Due reviews that did not fit in today's picks. */
  backlog: number;
}

export interface ExamNotice {
  line: string;
  /** Tells that the number of new cards changes or changed. */
  note?: string;
  /** Whether to offer fewer new cards. */
  askSlow: boolean;
}

function newCardOutlook({ plan, day, newLeft, newToday }: ExamNoticeInput, left: number): string {
  if (newLeft === 0) return '';
  const perDay = plan.slowNew ? SLOW_NEW_CARDS : DAILY_NEW_CARDS;
  const afterToday = newLeft - newToday;
  const normalDays = Math.max(0, left - SPRINT_DAYS - 1);
  const unseen = afterToday - normalDays * perDay;
  if (unseen > 0) return ` · 이 속도면 새 카드 ${unseen}장이 남아요`;
  const [, month, date] = addDays(day, Math.ceil(afterToday / perDay)).split('-').map(Number);
  return ` · 새 카드는 ${month}월 ${date}일쯤 끝나요`;
}

function noticeLine(input: ExamNoticeInput): string {
  const left = daysLeft(input.plan, input.day);
  if (left === undefined) return '시험일을 정하면 계획을 세워 드려요';
  if (left === 0) return '오늘 시험이에요';
  if (left > SPRINT_DAYS) return `시험까지 ${left}일${newCardOutlook(input, left)}`;
  return `시험까지 ${left}일 · ${input.rule?.sprintExam ? '' : '내일부터 '}시험일에 잊기 쉬운 카드부터 복습해요`;
}

/** A slower pace starts tomorrow, so it means nothing once today or tomorrow is in the sprint. */
const canSlowTomorrow = (plan: ExamPlan, day: string): boolean =>
  !isSprint(plan, day) && !isSprint(plan, addDays(day, 1));

function noticeNote({ plan, day, rule, newLeft }: ExamNoticeInput): string | undefined {
  if (plan.slowNew) return rule?.newCards === SLOW_NEW_CARDS || !canSlowTomorrow(plan, day) ? undefined : `내일부터 새 카드를 ${SLOW_NEW_CARDS}장씩 풀어요`;
  return rule?.resumed && newLeft > 0 ? `새 카드를 다시 ${DAILY_NEW_CARDS}장씩 풀어요` : undefined;
}

/** What the today tab says above the bundles. */
export function examNotice(input: ExamNoticeInput): ExamNotice {
  const { plan, day, newLeft, newToday, backlog } = input;
  return {
    line: noticeLine(input),
    note: noticeNote(input),
    askSlow: backlog > BACKLOG_ASK && newLeft > newToday && !plan.slowNew && canSlowTomorrow(plan, day) &&
      (!plan.slowAskAfter || day >= plan.slowAskAfter),
  };
}
