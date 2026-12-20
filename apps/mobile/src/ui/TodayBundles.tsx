import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import {
  TODAY_BUNDLE_LABEL,
  effectiveMemory,
  todayProgress,
  type TodayBundleKind,
} from '@flashcards/types';
import { useActiveLibrary } from './useActiveLibrary';
import { ExamNotice } from './ExamNotice';
import { Icon } from './Icon';
import type { Navigation, Route } from './navigation';
import { todayTones } from './palette';
import { radius, useUI } from './theme';
import { Text } from './Typography';
import { useTodayPicks } from './useTodayPicks';

/** Every bundle starts straight in a quiz: 리스트 고르기 for `list`, 4지선다 for the others. */
export const todayStart = (bundle: TodayBundleKind): Route => ({ type: 'today-quiz', bundle });

/** `left` is how many cards are not answered yet today. */
type Bundle = { kind: TodayBundleKind; total: number; left: number; done: boolean };

/** The reviews in the first row; weak cards have their own. */
const MAIN_REVIEWS = ['choice', 'list'] as const;

const QUIZ_NAME: Record<TodayBundleKind, string> = { choice: '4지선다', list: '리스트 고르기', weak: '4지선다', new: '4지선다' };

type ToneKind = keyof typeof todayTones.light;

/** Decorative circles in the panel's top right corner. */
function PanelShapes({ kind, tone }: { kind: ToneKind; tone: (typeof todayTones.light)[ToneKind] }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.shapes}>
      <Svg width={128} height={128} viewBox="0 0 100 100">
        {kind === 'review' ? (
          <>
            <Circle cx={75} cy={25} r={60} fill={tone.shape1} />
            <Circle cx={75} cy={25} r={36} fill={tone.shape2} />
            <Circle cx={75} cy={25} r={15} fill={tone.shape3} />
          </>
        ) : kind === 'weak' ? (
          <>
            <Circle cx={70} cy={0} r={62} fill={tone.shape1} />
            <Circle cx={100} cy={30} r={38} fill={tone.shape2} />
          </>
        ) : (
          <>
            <Circle cx={100} cy={0} r={90} fill={tone.shape1} />
            <Circle cx={100} cy={0} r={50} fill={tone.shape2} />
          </>
        )}
      </Svg>
    </View>
  );
}

/** One row of the today tab: how many cards are left, and a button per quiz. */
function TodayPanel({ title, kind, bundles, empty, nav }: {
  title: string;
  kind: ToneKind;
  bundles: Bundle[];
  /** Shown instead of the count when there is nothing to do. */
  empty: string;
  nav: Navigation;
}) {
  const { dark } = useUI();
  const total = bundles.reduce((sum, bundle) => sum + bundle.total, 0);
  const left = bundles.reduce((sum, bundle) => sum + bundle.left, 0);
  const done = total > 0 && bundles.every(bundle => bundle.done);
  const tone = todayTones[dark ? 'dark' : 'light'][kind];
  return (
    <View style={[styles.panel, { backgroundColor: tone.bg }]}>
      <PanelShapes kind={kind} tone={tone} />
      <View>
        <Text accessibilityRole="header" style={[styles.title, { color: tone.ink }]}>{title}</Text>
        {total === 0 ? (
          <Text style={{ maxWidth: '75%', fontSize: 15, lineHeight: 24, color: tone.muted }}>{empty}</Text>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 12 }}>
            {done ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name="check" size={30} color={tone.ink} />
                <Text style={{ fontSize: 30, lineHeight: 42, fontWeight: '700', color: tone.ink }}>완료</Text>
              </View>
            ) : (
              <Text style={[styles.count, { color: tone.ink }]}>
                {left}
                <Text style={{ fontSize: 20, letterSpacing: 0, color: tone.ink }}>장</Text>
              </Text>
            )}
            <Text style={{ fontSize: 14, color: tone.muted }}>
              {done ? `${total}장을 모두 풀었어요` : left < total ? `${total}장 중 ${total - left}장을 풀었어요` : '아직 시작하지 않았어요'}
            </Text>
          </View>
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
          {bundles.map(({ kind: bundleKind, ...bundle }) => {
            const action = bundle.done ? '다시 하기' : bundle.left < bundle.total ? '이어서 하기' : '시작';
            const color = bundle.done ? tone.ink : tone.onButton;
            return (
              <Pressable
                key={bundleKind}
                accessibilityRole="button"
                accessibilityLabel={`${TODAY_BUNDLE_LABEL[bundleKind]} ${action}`}
                onPress={() => nav.go(todayStart(bundleKind))}
                style={({ pressed }) => [styles.button, { backgroundColor: bundle.done ? tone.track : tone.button, opacity: pressed ? 0.85 : 1 }]}
              >
                <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, fontWeight: '700', color }}>
                  {QUIZ_NAME[bundleKind]} {bundle.done ? bundle.total : bundle.left}장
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

/** The whole today tab: the exam notice, then reviews, weak cards and new cards in three rows filling the screen. */
export function TodayBundles({ nav }: { nav: Navigation }) {
  const { cards } = useActiveLibrary();
  const { picks } = useTodayPicks();
  if (!picks) return null;
  const bundle = (kind: TodayBundleKind): Bundle => ({ kind, ...todayProgress(picks, kind, cards) });
  const hasCards = ({ total }: Bundle) => total > 0;
  return (
    <>
      <ExamNotice picks={picks} cards={cards} nav={nav} />
      <TodayPanel
        title="오늘의 복습"
        kind="review"
        bundles={MAIN_REVIEWS.map(bundle).filter(hasCards)}
        empty={cards.some(card => effectiveMemory(card) !== undefined) ? '오늘 복습할 카드가 없어요' : '퀴즈를 풀면 복습 일정이 생겨요'}
        nav={nav}
      />
      <TodayPanel title={TODAY_BUNDLE_LABEL.weak} kind="weak" bundles={[bundle('weak')].filter(hasCards)} empty="오늘 복습할 약점 카드가 없어요" nav={nav} />
      <TodayPanel title="오늘의 새 카드" kind="fresh" bundles={[bundle('new')].filter(hasCards)} empty={picks.rule?.sprintExam ? '시험 전까지는 복습에 집중해요' : '모든 카드를 한 번씩 풀었어요'} nav={nav} />
    </>
  );
}

const styles = StyleSheet.create({
  // Grows to share the screen; small phones and large text scroll instead.
  panel: { flexGrow: 1, justifyContent: 'space-between', borderRadius: 28, padding: 14, gap: 8, overflow: 'hidden' },
  shapes: { position: 'absolute', top: 0, right: 0 },
  title: { fontSize: 18, lineHeight: 26, fontWeight: '700', letterSpacing: -0.4 },
  count: { fontSize: 38, lineHeight: 42, fontWeight: '700', letterSpacing: -2 },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  button: { minHeight: 44, borderRadius: 16, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
