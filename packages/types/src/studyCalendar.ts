import { addDays, weekdayOf } from './day.ts';
import type { StudyDays } from './studyLog.ts';

/** What the study log shows: weeks start on Sunday, and days before the first record are not days without study. */

/** The heads of the calendar's columns. */
export const WEEKDAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

interface StudyTotal {
  answered: number;
  correct: number;
}

/** Every device's numbers from `from` to `to`, both included. */
function totalOf(days: StudyDays, from: string, to: string): StudyTotal {
  const total: StudyTotal = { answered: 0, correct: 0 };
  for (const [day, devices] of Object.entries(days)) {
    if (day < from || day > to) continue;
    for (const [answered, correct] of Object.values(devices)) {
      total.answered += answered;
      total.correct += correct;
    }
  }
  return total;
}

/** `110장 · 정답률 79%`, or `0장` when nothing was answered. */
function totalText({ answered, correct }: StudyTotal): string {
  const cards = `${answered.toLocaleString('ko-KR')}장`;
  return answered > 0 ? `${cards} · 정답률 ${Math.round((correct / answered) * 100)}%` : cards;
}

/** The first day any device recorded. */
export function studyStart(days: StudyDays): string | undefined {
  let start: string | undefined;
  for (const day of Object.keys(days)) if (start === undefined || day < start) start = day;
  return start;
}

const isBeforeStart = (start: string | undefined, day: string) => start === undefined || day < start;

function dayText(total: StudyTotal, day: string, beforeStart: boolean): string {
  const [, month, date] = day.split('-').map(Number);
  const result = total.answered > 0 ? totalText(total) : beforeStart ? '기록이 없어요' : '푼 카드가 없어요';
  return `${month}월 ${date}일 · ${result}`;
}

/** `12월 24일 · 110장 · 정답률 79%`; a day without answers tells whether recording had started by then. */
export const studyDayText = (days: StudyDays, day: string): string =>
  dayText(totalOf(days, day, day), day, isBeforeStart(studyStart(days), day));

/** This week up to today, and last week unless recording started after it. */
export function studyWeeks(days: StudyDays, today: string): { thisWeek: string; lastWeek?: string } {
  const sunday = addDays(today, -weekdayOf(today));
  const lastSaturday = addDays(sunday, -1);
  return {
    thisWeek: totalText(totalOf(days, sunday, today)),
    ...(!isBeforeStart(studyStart(days), lastSaturday) && {
      lastWeek: totalText(totalOf(days, addDays(sunday, -7), lastSaturday)),
    }),
  };
}

export type StudyLevel = 0 | 1 | 2 | 3 | 4;

/** Color step of a day; 0 has no color. */
export function studyLevel(answered: number): StudyLevel {
  if (answered >= 150) return 4;
  if (answered >= 80) return 3;
  if (answered >= 30) return 2;
  return answered > 0 ? 1 : 0;
}

export interface StudyCalendarDay {
  day: string;
  date: number;
  level: StudyLevel;
  isToday: boolean;
  isFuture: boolean;
  /** Outside the record: still to come, or before its first day. */
  isFaint: boolean;
  /** The day in words, as in `studyDayText`. */
  label: string;
}

export interface StudyMonth {
  title: string;
  /** Rows of seven, Sunday first; null outside the month. */
  weeks: (StudyCalendarDay | null)[][];
  /** The months to turn to ('YYYY-MM'): back to the first record, ahead to this month. */
  previous?: string;
  next?: string;
}

/** The calendar page of `month` ('YYYY-MM'). */
export function studyMonth(days: StudyDays, month: string, today: string): StudyMonth {
  const start = studyStart(days);
  const first = `${month}-01`;
  const cells: (StudyCalendarDay | null)[] = Array.from({ length: weekdayOf(first) }, () => null);
  let day = first;
  for (; day.startsWith(month); day = addDays(day, 1)) {
    const total = totalOf({ [day]: days[day] ?? {} }, day, day);
    const beforeStart = isBeforeStart(start, day);
    const isFuture = day > today;
    cells.push({
      day, date: Number(day.slice(8)), level: studyLevel(total.answered),
      isToday: day === today, isFuture, isFaint: isFuture || beforeStart,
      label: dayText(total, day, beforeStart),
    });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const [year, number] = month.split('-').map(Number);
  return {
    title: `${year}년 ${number}월`,
    weeks: Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7)),
    ...(start !== undefined && start < first && { previous: addDays(first, -1).slice(0, 7) }),
    ...(month < today.slice(0, 7) && { next: day.slice(0, 7) }),
  };
}
