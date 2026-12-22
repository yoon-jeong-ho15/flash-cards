import React from 'react';
import { Pressable } from 'react-native';
import { examLine, type ExamPlan, type TodayPicks } from '@flashcards/types';
import { Icon } from './Icon';
import type { Navigation } from './navigation';
import { useUI } from './theme';
import { Text } from './Typography';

/** The exam countdown above today's blocks. */
export function ExamNotice({ picks, plan, nav }: { picks: TodayPicks; plan: ExamPlan; nav: Navigation }) {
  const { colors, s } = useUI();
  const line = examLine(plan, picks.day, picks.sprintExam !== undefined);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={line}
      accessibilityHint="시험일 설정을 열어요"
      onPress={() => nav.go({ type: 'account' })}
      style={({ pressed }) => ({ minHeight: 44, marginVertical: -4, flexDirection: 'row', alignItems: 'center', gap: 4, opacity: pressed ? 0.7 : 1 })}
    >
      <Text style={[s.text, { flexShrink: 1, fontWeight: '600' }]}>{line}</Text>
      <Icon name="chevron" size={18} color={colors.muted} />
    </Pressable>
  );
}
