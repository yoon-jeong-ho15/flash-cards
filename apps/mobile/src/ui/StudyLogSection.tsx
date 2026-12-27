import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  localDay, studyDayText, studyLogFromStored, studyMonth, studyStart, studyWeeks, type StudyCalendarDay, type StudyLevel,
} from '@flashcards/types';
import { useStore } from '../platform/runtime';
import { Icon } from './Icon';
import { useUI } from './theme';
import { Text } from './Typography';

const weekdays = ['일', '월', '화', '수', '목', '금', '토'];

/** Opacity (hex) behind each step's digits; darker means more cards. */
const levelAlpha: Record<StudyLevel, string> = { 0: '00', 1: '33', 2: '66', 3: 'BF', 4: 'FF' };

function DayCell({ cell, isToday, isSelected, onPress }: { cell: StudyCalendarDay; isToday: boolean; isSelected: boolean; onPress: () => void }) {
  const { colors, dark } = useUI();
  const { level, isFuture, beforeStart } = cell;
  const isFaint = isFuture || (beforeStart && level === 0);
  // Digits keep a 4.5:1 contrast on every step in both themes.
  const color = isFaint ? colors.muted : level === 4 || (level === 3 && dark) ? colors.onSuccess : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isToday ? `오늘, ${cell.label}` : cell.label}
      accessibilityState={{ selected: isSelected, disabled: isFuture }}
      disabled={isFuture}
      onPress={onPress}
      style={{
        flex: 1, minHeight: 44, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center',
        borderColor: isSelected ? colors.ink : 'transparent',
        backgroundColor: level === 0 ? 'transparent' : `${colors.success}${levelAlpha[level]}`,
      }}
    >
      <Text style={{ fontSize: 13, lineHeight: 18, fontWeight: isFaint ? '400' : '600', color }}>{cell.date}</Text>
      {/* In the digits' color, so today shows on every step. The outline is for the picked day. */}
      {isToday && <View testID="today-mark" style={{ position: 'absolute', bottom: 4, width: 4, height: 4, borderRadius: 2, backgroundColor: color }} />}
    </Pressable>
  );
}

function TurnButton({ label, month, isBack = false, onTurn }: { label: string; month?: string; isBack?: boolean; onTurn: (month: string) => void }) {
  const { colors } = useUI();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !month }}
      disabled={!month}
      onPress={() => { if (month) onTurn(month); }}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: month ? 1 : 0.35,
        transform: [{ rotate: isBack ? '180deg' : '0deg' }] }}
    >
      <Icon name="chevron" size={20} color={colors.ink} />
    </Pressable>
  );
}

/** The account tab's calendar of cards answered per day, with this week next to the last one. */
export function StudyLogSection({ now }: { now: number }) {
  const { colors, s } = useUI();
  const { studyLog } = useStore().preferences;
  const days = useMemo(() => studyLogFromStored(studyLog)?.days ?? {}, [studyLog]);
  const today = localDay(now);
  // Null follows today, also past midnight: this tab stays open.
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [pickedMonth, setPickedMonth] = useState<string | null>(null);
  const thisMonth = today.slice(0, 7);
  const selected = pickedDay ?? today;
  const month = useMemo(() => studyMonth(days, pickedMonth ?? thisMonth, today), [days, pickedMonth, thisMonth, today]);
  const weeks = useMemo(() => studyWeeks(days, today), [days, today]);
  const turnTo = (next: string) => setPickedMonth(next === thisMonth ? null : next);

  return (
    <View style={{ gap: 10 }}>
      <Text style={s.h2}>학습 기록</Text>
      <View style={[s.box, { gap: 12 }]}>
        {studyStart(days) === undefined ? (
          <Text style={s.muted}>퀴즈를 풀면 날짜별 기록이 쌓여요</Text>
        ) : (
          <>
            <View style={[s.row, { flexWrap: 'nowrap', justifyContent: 'space-between' }]}>
              <TurnButton label="이전 달" month={month.previous} isBack onTurn={turnTo} />
              <Text accessibilityLiveRegion="polite" style={[s.text, { fontWeight: '600' }]}>{month.title}</Text>
              <TurnButton label="다음 달" month={month.next} onTurn={turnTo} />
            </View>
            <View style={{ gap: 4 }}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 4 }}>
                {weekdays.map((weekday) => (
                  <Text key={weekday} style={[s.label, { flex: 1, textAlign: 'center' }]}>{weekday}</Text>
                ))}
              </View>
              {/* Blanks have the days' border width, which counts toward the width of a column. */}
              {month.weeks.map((week, row) => (
                <View key={`${month.title}-${row}`} style={{ flexDirection: 'row', gap: 4 }}>
                  {week.map((cell, column) => cell ? (
                    <DayCell
                      key={cell.day}
                      cell={cell}
                      isToday={cell.day === today}
                      isSelected={cell.day === selected}
                      onPress={() => setPickedDay(cell.day === today ? null : cell.day)}
                    />
                  ) : <View key={`blank-${column}`} style={{ flex: 1, borderWidth: 2, borderColor: 'transparent' }} />)}
                </View>
              ))}
            </View>
            <Text accessibilityLiveRegion="polite" style={[s.text, { fontWeight: '600' }]}>{studyDayText(days, selected)}</Text>
            <View style={{ gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
              {([['이번 주', weeks.thisWeek], ['지난주', weeks.lastWeek]] as const).map(([label, total]) => total !== undefined && (
                <View key={label} accessible style={[s.row, { gap: 12 }]}>
                  <Text style={s.muted}>{label}</Text>
                  <Text style={[s.text, { fontWeight: '600' }]}>{total}</Text>
                </View>
              ))}
            </View>
          </>
        )}
      </View>
    </View>
  );
}
