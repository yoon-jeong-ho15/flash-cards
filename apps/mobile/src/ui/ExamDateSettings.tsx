import React, { useState } from 'react';
import { View } from 'react-native';
import { examDateError, localDay } from '@flashcards/types';
import { Button, Field, useBusyAction } from './kit';
import { useUI } from './theme';
import { Text } from './Typography';
import { useExamPlan } from './useExamPlan';

const FIELDS = [['연', 4], ['월', 2], ['일', 2]] as const;
const partsOf = (date?: string) => date?.split('-').map(part => String(Number(part))) ?? ['', '', ''];

/** The account screen's exam date. Give it a key per account, so typed numbers never move to another one. */
export function ExamDateSettings() {
  const { s } = useUI();
  const { plan, update } = useExamPlan();
  const [parts, setParts] = useState(() => partsOf(plan.examDate));
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useBusyAction();
  const [year, month, day] = parts;
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;

  const save = (examDate: string | undefined) => {
    void run(async () => {
      await update({ examDate });
      setParts(partsOf(examDate));
      setError(null);
    });
  };
  const submit = () => {
    const problem = examDateError(date, localDay(Date.now()));
    if (problem) setError(problem);
    else save(date);
  };

  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" style={s.h2}>시험일</Text>
      <View style={[s.box, { gap: 12 }]}>
        <Text style={s.muted}>내일 목록부터 적용돼요. 이 기기에만 저장돼요.</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {FIELDS.map(([label, length], index) => (
            <View key={label} style={{ flex: length === 4 ? 3 : 2 }}>
              <Field
                label={label}
                value={parts[index]}
                maxLength={length}
                keyboardType="number-pad"
                onChangeText={text => {
                  setParts(current => current.map((part, i) => (i === index ? text.replace(/\D/g, '') : part)));
                  setError(null);
                }}
              />
            </View>
          ))}
        </View>
        {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        <Button title="저장" busy={busy} disabled={date === plan.examDate} onPress={submit} />
        {plan.examDate && <Button title="지우기" tone="secondary" disabled={busy} onPress={() => save(undefined)} />}
      </View>
    </View>
  );
}
