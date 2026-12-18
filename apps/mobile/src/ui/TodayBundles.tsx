import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  REVIEW_BUNDLES,
  TODAY_BUNDLE_LABEL,
  effectiveMemory,
  todayProgress,
  type TodayBundleKind,
} from '@flashcards/types';
import { useActiveLibrary } from './useActiveLibrary';
import { Icon } from './Icon';
import type { Navigation, Route } from './navigation';
import { radius, useUI } from './theme';
import { Text } from './Typography';
import { useTodayPicks } from './useTodayPicks';

/** Every bundle starts straight in a quiz: 리스트 고르기 for `list`, 4지선다 for the others. */
export const todayStart = (bundle: TodayBundleKind): Route => ({ type: 'today-quiz', bundle });

/** `left` is how many cards are not answered yet today. */
type Bundle = { kind: TodayBundleKind; total: number; left: number; done: boolean };

const QUIZ_NAME: Record<TodayBundleKind, string> = { choice: '4지선다', list: '리스트 고르기', new: '4지선다' };

/** One of the two halves of the today tab: how many cards are left, and a button per quiz. */
function TodayPanel({ title, main = false, bundles, empty, nav }: {
  title: string;
  /** The dark panel is the day's main task. */
  main?: boolean;
  bundles: Bundle[];
  /** Shown instead of the count when there is nothing to do. */
  empty: string;
  nav: Navigation;
}) {
  const { colors, s, dark } = useUI();
  const total = bundles.reduce((sum, bundle) => sum + bundle.total, 0);
  const left = bundles.reduce((sum, bundle) => sum + bundle.left, 0);
  const done = total > 0 && bundles.every(bundle => bundle.done);
  const tone = !main
    ? { ink: colors.ink, muted: colors.muted, track: colors.track, bar: colors.primary, button: colors.primary, onButton: colors.onPrimary, again: colors.subtle }
    : dark
      ? { ink: colors.ink, muted: colors.muted, track: colors.accentBorder, bar: colors.primary, button: colors.ink, onButton: colors.pale, again: colors.accentBorder }
      : { ink: colors.card, muted: '#B9BAC9', track: '#3A3B52', bar: '#A5B4FC', button: colors.card, onButton: colors.ink, again: '#3A3B52' };
  return (
    <View style={[main ? { backgroundColor: dark ? colors.pale : colors.ink } : s.box, styles.panel]}>
      <Text accessibilityRole="header" style={[styles.title, { color: tone.ink }]}>{title}</Text>
      <View style={styles.body}>
        {total === 0 ? (
          <Text style={{ fontSize: 17, lineHeight: 26, color: tone.muted }}>{empty}</Text>
        ) : done ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name="check" size={36} color={tone.ink} />
              <Text style={{ fontSize: 36, lineHeight: 44, fontWeight: '700', color: tone.ink }}>완료</Text>
            </View>
            <Text style={{ fontSize: 15, color: tone.muted }}>{total}장을 모두 풀었어요</Text>
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
              <Text style={[styles.count, { color: tone.ink }]}>{left}</Text>
              <Text style={{ fontSize: 22, fontWeight: '700', color: tone.ink }}>장</Text>
            </View>
            <Text style={{ fontSize: 15, color: tone.muted }}>
              {left < total ? `${total}장 중 ${total - left}장을 풀었어요` : '아직 시작하지 않았어요'}
            </Text>
          </>
        )}
      </View>
      {total > 0 && (
        <View accessibilityRole="progressbar" accessibilityLabel={`${title} 진행`} accessibilityValue={{ min: 0, max: total, now: total - left }}
          style={[styles.track, { backgroundColor: tone.track }]}>
          <View style={{ width: `${((total - left) / total) * 100}%`, height: '100%', borderRadius: radius.pill, backgroundColor: tone.bar }} />
        </View>
      )}
      {bundles.length > 0 && (
        <View style={{ gap: 8 }}>
          {bundles.map(({ kind, ...bundle }) => {
            const action = bundle.done ? '다시 하기' : bundle.left < bundle.total ? '이어서 하기' : '시작';
            const color = bundle.done ? tone.ink : tone.onButton;
            return (
              <Pressable
                key={kind}
                accessibilityRole="button"
                accessibilityLabel={`${TODAY_BUNDLE_LABEL[kind]} ${action}`}
                onPress={() => nav.go(todayStart(kind))}
                style={({ pressed }) => [styles.button, { backgroundColor: bundle.done ? tone.again : tone.button, opacity: pressed ? 0.85 : 1 }]}
              >
                <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, fontWeight: '700', color }}>
                  {QUIZ_NAME[kind]} {bundle.done ? bundle.total : bundle.left}장
                </Text>
                <Text style={{ fontSize: 16, fontWeight: '700', color }}>{action}</Text>
                <Icon name={bundle.done ? 'rotate' : 'play'} size={18} color={color} />
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

/** The whole today tab: today's reviews and today's new cards, filling the screen. */
export function TodayBundles({ nav }: { nav: Navigation }) {
  const { cards } = useActiveLibrary();
  const { picks } = useTodayPicks();
  if (!picks) return null;
  const bundle = (kind: TodayBundleKind): Bundle => ({ kind, ...todayProgress(picks, kind, cards) });
  const hasCards = ({ total }: Bundle) => total > 0;
  return (
    <>
      <TodayPanel
        title="오늘의 복습"
        main
        bundles={REVIEW_BUNDLES.map(bundle).filter(hasCards)}
        empty={cards.some(card => effectiveMemory(card) !== undefined) ? '오늘 복습할 카드가 없어요' : '퀴즈를 풀면 복습 일정이 생겨요'}
        nav={nav}
      />
      <TodayPanel title="오늘의 새 카드" bundles={[bundle('new')].filter(hasCards)} empty="모든 카드를 한 번씩 풀었어요" nav={nav} />
    </>
  );
}

const styles = StyleSheet.create({
  // Grows to share the screen; small phones and large text scroll instead.
  panel: { flexGrow: 1, borderRadius: 28, padding: 20, gap: 14 },
  title: { fontSize: 20, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4 },
  body: { flexGrow: 1, gap: 4 },
  count: { fontSize: 72, lineHeight: 80, fontWeight: '700', letterSpacing: -3 },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  button: { minHeight: 54, borderRadius: 16, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
