/** Days are device-local calendar days written 'YYYY-MM-DD', so plain string order is date order. */

const pad = (n: number) => String(n).padStart(2, '0');

/** The device-local calendar day of `now`. */
export function localDay(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const partsOf = (day: string) => day.split('-').map(Number) as [number, number, number];

/** The day as UTC midnight: every UTC day is 24 hours long, so day math never meets daylight saving. */
const utcOf = (day: string) => {
  const [year, month, date] = partsOf(day);
  return Date.UTC(year, month - 1, date);
};
const dayOfUtc = (time: number) => new Date(time).toISOString().slice(0, 10);

/** True for a day that exists on the calendar; 'YYYY-02-30' does not. */
export function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const time = utcOf(value);
  return Number.isFinite(time) && dayOfUtc(time) === value;
}

const DAY_MS = 86400000;

export const addDays = (day: string, count: number): string => dayOfUtc(utcOf(day) + count * DAY_MS);

/** Calendar days from one day to another; negative when `to` is earlier. */
export const daysBetween = (from: string, to: string): number => Math.round((utcOf(to) - utcOf(from)) / DAY_MS);

/** The device-local time (ms) of `hour` on a day. */
export function dayTime(day: string, hour = 0): number {
  const [year, month, date] = partsOf(day);
  return new Date(year, month - 1, date, hour).getTime();
}
