import { useMemo, useState } from 'react';
import { localDay, studyDayText, studyMonth, studyStart, studyWeeks, type StudyLevel } from '@flashcards/types';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useStudyDays } from '../../hooks/useStudyDays';
import { cn } from '@/lib/utils';

const weekdays = ['일', '월', '화', '수', '목', '금', '토'];

/** Darker means more cards. Each step's digits keep a 4.5:1 contrast in both themes. */
const levelClasses: Record<StudyLevel, string> = {
  0: 'hover:bg-muted',
  1: 'bg-success/20',
  2: 'bg-success/40',
  3: 'bg-success/75 dark:text-success-foreground',
  4: 'bg-success text-success-foreground',
};

const turnClasses =
  'flex h-10 w-10 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/25 disabled:pointer-events-none disabled:opacity-35';

/** The account page's calendar of cards answered per day, with this week next to the last one. */
export function StudyLogSection({ now }: { now: number }) {
  const days = useStudyDays();
  const today = localDay(now);
  // Null follows today, also past midnight.
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [pickedMonth, setPickedMonth] = useState<string | null>(null);
  const selected = pickedDay ?? today;
  const thisMonth = today.slice(0, 7);
  const month = useMemo(() => studyMonth(days, pickedMonth ?? thisMonth, today), [days, pickedMonth, thisMonth, today]);
  const weeks = useMemo(() => studyWeeks(days, today), [days, today]);
  const turnTo = (next = thisMonth) => setPickedMonth(next === thisMonth ? null : next);

  return (
    <section aria-labelledby="study-log" className="mt-2 flex flex-col gap-2.5">
      <h2 id="study-log" className="text-h2">학습 기록</h2>
      <div className="surface flex flex-col gap-3 p-4">
        {studyStart(days) === undefined ? (
          <p className="text-[13px] leading-5 text-muted-foreground">퀴즈를 풀면 날짜별 기록이 쌓여요</p>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <button type="button" aria-label="이전 달" disabled={!month.previous} onClick={() => turnTo(month.previous)} className={turnClasses}>
                <ChevronLeft aria-hidden="true" className="h-5 w-5" />
              </button>
              <h3 aria-live="polite" className="text-[15px] font-semibold tabular-nums">{month.title}</h3>
              <button type="button" aria-label="다음 달" disabled={!month.next} onClick={() => turnTo(month.next)} className={turnClasses}>
                <ChevronRight aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {weekdays.map((weekday) => (
                <span key={weekday} aria-hidden="true" className="text-label text-center">{weekday}</span>
              ))}
              {month.weeks.flat().map((cell, index) =>
                cell ? (
                  <button
                    key={cell.day}
                    type="button"
                    aria-label={cell.label}
                    aria-pressed={cell.day === selected}
                    aria-current={cell.day === today ? 'date' : undefined}
                    disabled={cell.isFuture}
                    onClick={() => setPickedDay(cell.day === today ? null : cell.day)}
                    className={cn(
                      'relative flex h-10 min-w-0 items-center justify-center rounded-[10px] border-2 border-transparent text-[13px] font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/25 disabled:pointer-events-none',
                      levelClasses[cell.level],
                      (cell.isFuture || (cell.beforeStart && cell.level === 0)) && 'font-normal text-muted-foreground',
                      cell.day === selected && 'border-foreground'
                    )}
                  >
                    {cell.date}
                    {/* In the digits' color, so today shows on every step. The outline is for the picked day. */}
                    {cell.day === today && <span data-today-mark="" aria-hidden="true" className="absolute bottom-1 h-1 w-1 rounded-full bg-current" />}
                  </button>
                ) : (
                  <span key={`blank-${index}`} />
                )
              )}
            </div>
            <p aria-live="polite" className="text-sm font-semibold tabular-nums">{studyDayText(days, selected)}</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-border pt-3 text-sm tabular-nums">
              <dt className="text-muted-foreground">이번 주</dt>
              <dd className="font-semibold">{weeks.thisWeek}</dd>
              {weeks.lastWeek !== undefined && (
                <>
                  <dt className="text-muted-foreground">지난주</dt>
                  <dd className="font-semibold">{weeks.lastWeek}</dd>
                </>
              )}
            </dl>
          </>
        )}
      </div>
    </section>
  );
}
