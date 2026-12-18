import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  TODAY_BUNDLES,
  TODAY_BUNDLE_LABEL,
  TODAY_BUNDLE_METHOD,
  liveBundleIds,
  type TodayBundleKind,
} from '@flashcards/types';
import { useActiveLibrary } from './useActiveLibrary';
import { Icon } from './Icon';
import type { Navigation, Route } from './navigation';
import { radius, useThemedStyles, useUI, type Palette } from './theme';
import { Text } from './Typography';
import { useTodayPicks } from './useTodayPicks';

/** Where a bundle starts: weak and new cards are studied first, stale cards are quizzed, polish uses the list quiz. */
export const todayStart = (bundle: TodayBundleKind): Route =>
  bundle === 'weak' || bundle === 'new'
    ? { type: 'today-study', bundle }
    : { type: 'today-quiz', bundle, mode: bundle === 'polish' ? 'list' : undefined };

/** Today's bundles on the today tab; nothing when every bundle is empty. */
export function TodayBundles({ nav }: { nav: Navigation }) {
  const { colors, s } = useUI();
  const styles = useThemedStyles(createStyles);
  const { cards } = useActiveLibrary();
  const { picks } = useTodayPicks();
  const look: Record<TodayBundleKind, { icon: 'target' | 'restore' | 'sparkles' | 'star'; color: string; background: string }> = {
    weak: { icon: 'target', color: colors.red, background: colors.dangerBg },
    stale: { icon: 'restore', color: colors.caution, background: colors.cautionBg },
    new: { icon: 'sparkles', color: colors.primary, background: colors.pale },
    polish: { icon: 'star', color: colors.success, background: colors.successBg },
  };
  if (!picks) return null;
  const bundles = TODAY_BUNDLES.map(kind => ({ kind, count: liveBundleIds(picks, kind, cards).length })).filter(b => b.count > 0);
  if (!bundles.length) return null;
  return (
    <View accessibilityLabel="오늘의 카드 묶음" style={{ gap: 12 }}>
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
                <Text accessibilityRole="header" numberOfLines={1} style={[s.text, { fontSize: 15, fontWeight: '700' }]}>{TODAY_BUNDLE_LABEL[kind]}</Text>
                <Text numberOfLines={1} style={s.muted}>{count}장 · {TODAY_BUNDLE_METHOD[kind]}</Text>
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
