import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  REVIEW_BUNDLES,
  REVIEW_BUNDLE_LABEL,
  effectiveMemory,
  liveBundleIds,
  type ReviewBundleKind,
} from '@flashcards/types';
import { useActiveLibrary } from './useActiveLibrary';
import { Icon } from './Icon';
import type { Navigation, Route } from './navigation';
import { radius, useThemedStyles, useUI, type Palette } from './theme';
import { Text } from './Typography';
import { useTodayPicks } from './useTodayPicks';

/** Both review bundles start straight in a quiz: 4지선다 for `choice`, 리스트 고르기 for `list`. */
export const todayStart = (bundle: ReviewBundleKind): Route => ({ type: 'today-quiz', bundle });

/** Today's review bundles on the today tab. */
export function TodayBundles({ nav }: { nav: Navigation }) {
  const { colors, s } = useUI();
  const styles = useThemedStyles(createStyles);
  const { cards } = useActiveLibrary();
  const { picks } = useTodayPicks();
  const look: Record<ReviewBundleKind, { icon: 'listTodo' | 'listChecks'; color: string; background: string }> = {
    choice: { icon: 'listTodo', color: colors.primary, background: colors.pale },
    list: { icon: 'listChecks', color: colors.success, background: colors.successBg },
  };
  if (!picks) return null;
  const bundles = REVIEW_BUNDLES.map(kind => ({ kind, count: liveBundleIds(picks, kind, cards).length })).filter(b => b.count > 0);
  const title = <Text accessibilityRole="header" style={[s.text, { fontSize: 17, fontWeight: '700' }]}>오늘 복습할 카드</Text>;
  if (!bundles.length)
    return (
      <View style={{ gap: 12 }}>
        {title}
        <View style={[s.box, { padding: 16 }]}>
          <Text style={s.muted}>
            {cards.some(card => effectiveMemory(card) !== undefined)
              ? '오늘 복습을 모두 마쳤어요'
              : '세트에서 퀴즈를 풀면 복습 일정이 생겨요'}
          </Text>
        </View>
      </View>
    );
  return (
    <View style={{ gap: 12 }}>
      {title}
      {bundles.map(({ kind, count }) => {
        const done = picks.done.includes(kind);
        const tone = look[kind];
        return (
          <View key={kind} style={[s.box, styles.card]}>
            <View style={styles.head}>
              <View style={[styles.badge, { backgroundColor: tone.background }]}>
                <Icon name={tone.icon} size={20} color={tone.color} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text accessibilityRole="header" numberOfLines={1} style={[s.text, { fontSize: 15, fontWeight: '700' }]}>{REVIEW_BUNDLE_LABEL[kind]}</Text>
                <Text numberOfLines={1} style={s.muted}>{count}장</Text>
              </View>
              {done && (
                <View style={[styles.done, { backgroundColor: colors.successBg }]}>
                  <Icon name="check" size={14} color={colors.success} />
                  <Text style={{ fontSize: 12, fontWeight: '600', color: colors.success }}>완료</Text>
                </View>
              )}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${REVIEW_BUNDLE_LABEL[kind]} ${done ? '다시 하기' : '시작'}`}
              onPress={() => nav.go(todayStart(kind))}
              style={({ pressed }) => [styles.button, { backgroundColor: done ? colors.subtle : colors.primary, opacity: pressed ? 0.85 : 1 }]}
            >
              <Icon name={done ? 'rotate' : 'play'} size={16} color={done ? colors.ink : colors.onPrimary} />
              <Text style={{ fontSize: 15, fontWeight: '700', color: done ? colors.ink : colors.onPrimary }}>{done ? '다시 하기' : '시작'}</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const createStyles = (_colors: Palette) =>
  StyleSheet.create({
    card: { gap: 14, padding: 16 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    badge: { width: 40, height: 40, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    done: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
    button: { minHeight: 44, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  });
