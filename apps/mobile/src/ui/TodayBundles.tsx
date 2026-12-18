import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  REVIEW_BUNDLES,
  TODAY_BUNDLE_LABEL,
  effectiveMemory,
  liveBundleIds,
  type TodayBundleKind,
} from '@flashcards/types';
import { useActiveLibrary } from './useActiveLibrary';
import { Icon } from './Icon';
import type { Navigation, Route } from './navigation';
import { radius, useThemedStyles, useUI, type Palette } from './theme';
import { Text } from './Typography';
import { useTodayPicks } from './useTodayPicks';

/** Every bundle starts straight in a quiz: 리스트 고르기 for `list`, 4지선다 for the others. */
export const todayStart = (bundle: TodayBundleKind): Route => ({ type: 'today-quiz', bundle });

/** Today's review bundles and suggested new cards on the today tab. */
export function TodayBundles({ nav }: { nav: Navigation }) {
  const { colors, s } = useUI();
  const styles = useThemedStyles(createStyles);
  const { cards } = useActiveLibrary();
  const { picks } = useTodayPicks();
  const look: Record<TodayBundleKind, { icon: 'listTodo' | 'listChecks' | 'sparkles'; color: string; background: string }> = {
    choice: { icon: 'listTodo', color: colors.primary, background: colors.pale },
    list: { icon: 'listChecks', color: colors.success, background: colors.successBg },
    new: { icon: 'sparkles', color: colors.primary, background: colors.pale },
  };
  if (!picks) return null;
  const bundles = REVIEW_BUNDLES.map(kind => ({ kind, count: liveBundleIds(picks, kind, cards).length })).filter(b => b.count > 0);
  const newCount = liveBundleIds(picks, 'new', cards).length;
  const title = (text: string) => <Text accessibilityRole="header" style={[s.text, { fontSize: 17, fontWeight: '700' }]}>{text}</Text>;
  const bundleCard = (kind: TodayBundleKind, count: number) => {
    const done = picks.done.includes(kind);
    const tone = look[kind];
    return (
      <View key={kind} style={[s.box, styles.card]}>
        <View style={styles.head}>
          <View style={[styles.badge, { backgroundColor: tone.background }]}>
            <Icon name={tone.icon} size={20} color={tone.color} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text accessibilityRole="header" numberOfLines={1} style={[s.text, { fontSize: 15, fontWeight: '700' }]}>{TODAY_BUNDLE_LABEL[kind]}</Text>
            <Text numberOfLines={1} style={s.muted}>{kind === 'new' ? `${count}장 · 4지선다` : `${count}장`}</Text>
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
          accessibilityLabel={`${TODAY_BUNDLE_LABEL[kind]} ${done ? '다시 하기' : '시작'}`}
          onPress={() => nav.go(todayStart(kind))}
          style={({ pressed }) => [styles.button, { backgroundColor: done ? colors.subtle : colors.primary, opacity: pressed ? 0.85 : 1 }]}
        >
          <Icon name={done ? 'rotate' : 'play'} size={16} color={done ? colors.ink : colors.onPrimary} />
          <Text style={{ fontSize: 15, fontWeight: '700', color: done ? colors.ink : colors.onPrimary }}>{done ? '다시 하기' : '시작'}</Text>
        </Pressable>
      </View>
    );
  };
  return (
    <>
      <View style={{ gap: 12 }}>
        {title('오늘 복습할 카드')}
        {bundles.map(({ kind, count }) => bundleCard(kind, count))}
        {!bundles.length && (
          <View style={[s.box, { padding: 16 }]}>
            <Text style={s.muted}>
              {cards.some(card => effectiveMemory(card) !== undefined)
                ? '오늘 복습을 모두 마쳤어요'
                : '퀴즈를 풀면 복습 일정이 생겨요'}
            </Text>
          </View>
        )}
      </View>
      {newCount > 0 && (
        <View style={{ gap: 12 }}>
          {title('새로 시작할 카드')}
          {bundleCard('new', newCount)}
        </View>
      )}
    </>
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
