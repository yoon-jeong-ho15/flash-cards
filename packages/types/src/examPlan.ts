import { daysBetween, isDay } from './day.ts';

/** The sprint is the exam day and this many days before it. */
export const SPRINT_DAYS = 14;

/** The learner's plan, kept per account on each device. It never touches a card's memory. */
export interface ExamPlan {
  examDate?: string;
}

/** Reads a stored plan; an invalid date and fields of older versions are dropped. */
export function examPlanFromStored(value: unknown): ExamPlan {
  if (!value || typeof value !== 'object') return {};
  const { examDate } = value as Record<string, unknown>;
  return isDay(examDate) ? { examDate } : {};
}

/** Days left until the exam; undefined without an exam or after it. */
export function daysLeft(plan: ExamPlan, day: string): number | undefined {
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

/** The countdown above today's blocks. `sprinting`: today's reviews were picked for the exam day. */
export function examLine(plan: ExamPlan, day: string, sprinting: boolean): string {
  const left = daysLeft(plan, day);
  if (left === undefined) return '시험일을 정하면 남은 날을 알려 드려요';
  if (left === 0) return '오늘 시험이에요';
  if (left > SPRINT_DAYS) return `시험까지 ${left}일`;
  return `시험까지 ${left}일 · ${sprinting ? '' : '내일부터 '}시험일에 잊기 쉬운 카드부터 복습해요`;
}
