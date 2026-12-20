import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import {
  SLOW_ASK_PAUSE_DAYS,
  SLOW_NEW_CARDS,
  addDays,
  effectiveMemory,
  examNotice,
  reviewBacklog,
  type Card,
  type ReviewPicks,
} from '@flashcards/types';
import { Icon } from './Icon';
import { Button, useBusyAction } from './kit';
import type { Navigation } from './navigation';
import { useUI } from './theme';
import { Text } from './Typography';
import { useExamPlan } from './useExamPlan';

/** The exam countdown above today's bundles, and the offer of fewer new cards when reviews pile up. */
export function ExamNotice({ picks, cards, nav }: { picks: ReviewPicks; cards: Card[]; nav: Navigation }) {
  const { colors, s } = useUI();
  const { plan, update } = useExamPlan();
  const [busy, run] = useBusyAction();
  const counts = useMemo(() => {
    const today = new Set(picks.bundles.new);
    const unseen = cards.filter(card => !effectiveMemory(card));
    return {
      newLeft: unseen.length,
      newToday: unseen.filter(card => today.has(card.id)).length,
      backlog: reviewBacklog(cards, picks),
    };
  }, [cards, picks]);
  const { line, note, askSlow } = examNotice({ plan, day: picks.day, rule: picks.rule, ...counts });
  return (
    <View style={{ gap: 8 }}>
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
      {note && <Text accessibilityLiveRegion="polite" style={s.muted}>{note}</Text>}
      {askSlow && (
        <View style={[s.box, { gap: 12 }]}>
          <View style={{ gap: 2 }}>
            <Text style={[s.text, { fontWeight: '600' }]}>밀린 복습이 {counts.backlog}장이에요</Text>
            <Text style={s.muted}>새 카드를 잠시 {SLOW_NEW_CARDS}장으로 줄일까요?</Text>
          </View>
          <View style={{ gap: 8 }}>
            <Button title={`${SLOW_NEW_CARDS}장으로 줄이기`} busy={busy} onPress={() => { void run(() => update({ slowNew: true })); }} />
            <Button title="그대로 할게요" tone="secondary" disabled={busy}
              onPress={() => { void run(() => update({ slowAskAfter: addDays(picks.day, SLOW_ASK_PAUSE_DAYS) })); }} />
          </View>
        </View>
      )}
    </View>
  );
}
