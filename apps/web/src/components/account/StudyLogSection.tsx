import { useMemo, useState } from 'react';
import {
  localDay, studyDayText, studyMonth, studyStart, studyWeeks, WEEKDAY_NAMES, type StudyCalendarDay, type StudyLevel,
} from '@flashcards/types';
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';
import { useStudyDays } from '../../hooks/useStudyDays';
import { cn } from '@/lib/utils';

/** Darker means more cards. Each step's digits keep a 4.5:1 contrast in both themes. */
const levelClasses: Record<StudyLevel, string> = {
  0: 'hover:bg-muted',
  1: 'bg-success/20',
  2: 'bg-success/40',
  3: 'bg-success/75 dark:text-success-foreground',
  4: 'bg-success text-success-foreground',
};

function DayCell({ cell, isSelected, onPick }: { cell: StudyCalendarDay; isSelected: boolean; onPick: () => void }) {
  const { date, level, label, isToday, isFuture, isFaint } = cell;
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={isSelected}
      aria-current={isToday ? 'date' : undefined}
      disabled={isFuture}
      onClick={onPick}
      className={cn(
        'relative flex h-10 min-w-0 items-center justify-center rounded-[10px] border-2 border-transparent text-[13px] font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/25 disabled:pointer-events-none',
        levelClasses[level],
        isFaint && 'font-normal text-muted-foreground',
        isSelected && 'border-foreground'
      )}
    >
      {date}
      {/* In the digits' color, so today shows on every step. The outline is for the picked day. */}
      {isToday && <span data-today-mark="" aria-hidden="true" className="absolute bottom-1 h-1 w-1 rounded-full bg-current" />}
    </button>
  );
}

function TurnButton({ label, month, icon: Icon, onTurn }: { label: string; month?: string; icon: LucideIcon; onTurn: (month: string) => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={!month}
      onClick={() => { if (month) onTurn(month); }}
      className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/25 disabled:pointer-events-none disabled:opacity-35"
    >
      <Icon aria-hidden="true" className="h-5 w-5" />
    </button>
  );
}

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
  const turnTo = (next: string) => setPickedMonth(next === thisMonth ? null : next);

  return (
    <section aria-labelledby="study-log" className="mt-2 flex flex-col gap-2.5">
      <h2 id="study-log" className="text-h2">학습 기록</h2>
      <div className="surface flex flex-col gap-3 p-4">
        {studyStart(days) === undefined ? (
          <p className="text-[13px] leading-5 text-muted-foreground">퀴즈를 풀면 날짜별 기록이 쌓여요</p>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <TurnButton label="이전 달" month={month.previous} icon={ChevronLeft} onTurn={turnTo} />
              <h3 aria-live="polite" className="text-[15px] font-semibold tabular-nums">{month.title}</h3>
              <TurnButton label="다음 달" month={month.next} icon={ChevronRight} onTurn={turnTo} />
            </div>
            <div className="grid grid-cols-7 gap-1">
              {WEEKDAY_NAMES.map((weekday) => (
                <span key={weekday} aria-hidden="true" className="text-label text-center">{weekday}</span>
              ))}
              {month.weeks.flat().map((cell, index) =>
                cell ? (
                  <DayCell
                    key={cell.day}
                    cell={cell}
                    isSelected={cell.day === selected}
                    onPick={() => setPickedDay(cell.isToday ? null : cell.day)}
                  />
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
