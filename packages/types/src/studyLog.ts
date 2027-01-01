import { addDays, localDay } from './day.ts';
import { gradeOf } from './memory.ts';
import type { QuizAnswer } from './quiz.ts';

/**
 * How many quiz cards were answered each day: day -> device -> [answered, correct]. A device only ever raises its own
 * numbers, so the larger one is always the newer one and nothing is counted twice however often devices sync.
 */
export type StudyDays = Record<string, Record<string, [number, number]>>;

export interface StudyLog {
  /** A random id for this device's numbers. It says nothing about the device or its user. */
  device: string;
  days: StudyDays;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value;

const isCount = (value: unknown): value is [number, number] =>
  Array.isArray(value) && value.length === 2 && value.every((n) => Number.isSafeInteger(n) && n >= 0) && value[1] <= value[0];

/** The readable days of a stored log. Only broken entries are dropped. */
export function studyDaysFromStored(value: unknown): StudyDays {
  const days: StudyDays = {};
  if (!isObject(value)) return days;
  for (const [day, devices] of Object.entries(value)) {
    if (!isDay(day) || !isObject(devices)) continue;
    const counts = Object.entries(devices).filter((entry): entry is [string, [number, number]] => isCount(entry[1]));
    if (counts.length > 0) days[day] = Object.fromEntries(counts);
  }
  return days;
}

/** A stored log, or undefined when there is none or its device is unknown. */
export function studyLogFromStored(value: unknown): StudyLog | undefined {
  if (!isObject(value) || typeof value.device !== 'string' || !value.device) return undefined;
  return { device: value.device, days: studyDaysFromStored(value.days) };
}

/** Counts one answer on the day of `now`. The first answer on a device makes its id. */
export function recordStudyAnswer(log: StudyLog | undefined, answer: QuizAnswer, now: number, newDevice: () => string): StudyLog {
  const { device, days } = log ?? { device: newDevice(), days: {} };
  const day = localDay(now);
  const [answered, correct] = days[day]?.[device] ?? [0, 0];
  const count: [number, number] = [answered + 1, correct + (gradeOf(answer) === 'good' ? 1 : 0)];
  return { device, days: { ...days, [day]: { ...days[day], [device]: count } } };
}

/**
 * Both logs' days in one. The order of merging never matters and merging twice changes nothing.
 * Returns `kept` itself when nothing changes, so callers can skip saving.
 */
export function mergeStudyDays(kept: StudyDays, other: StudyDays): StudyDays {
  let merged = kept;
  for (const [day, devices] of Object.entries(other)) {
    for (const [device, count] of Object.entries(devices)) {
      const own = merged[day]?.[device];
      if (own && (own[0] > count[0] || (own[0] === count[0] && own[1] >= count[1]))) continue;
      // Copied once, not per entry: a first sync can bring years of days.
      if (merged === kept) merged = { ...kept };
      merged[day] = { ...merged[day], [device]: count };
    }
  }
  return merged;
}

/**
 * This device's log with the account's days added. Without a log, the first days that arrive make one.
 * Returns `log` itself when they bring nothing new, so callers can skip saving.
 */
export function mergeStudyLog(log: StudyLog | undefined, shared: StudyDays, newDevice: () => string): StudyLog | undefined {
  const kept = log?.days ?? {};
  const days = mergeStudyDays(kept, shared);
  return days === kept ? log : { device: log?.device ?? newDevice(), days };
}

export const sameStudyDays = (a: StudyDays, b: StudyDays): boolean => mergeStudyDays(a, b) === a && mergeStudyDays(b, a) === b;
