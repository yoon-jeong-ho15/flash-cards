/** Days are device-local calendar days written 'YYYY-MM-DD', so plain string order is date order. */

const pad = (n: number) => String(n).padStart(2, '0');

/** The device-local calendar day of `now`. */
export function localDay(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The day as UTC midnight: every UTC day is 24 hours long, so day math never meets daylight saving. */
const utcOf = (day: string) => {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, date);
};
const dayOfUtc = (time: number) => new Date(time).toISOString().slice(0, 10);

const DAY_MS = 86400000;

export const addDays = (day: string, count: number): string => dayOfUtc(utcOf(day) + count * DAY_MS);

/** 0 is Sunday. */
export const weekdayOf = (day: string): number => new Date(utcOf(day)).getUTCDay();
