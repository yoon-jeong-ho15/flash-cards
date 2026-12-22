import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import {
  TODAY_BUNDLE_LABEL, todayFolders, type MoreKind, type TodayBlock, type TodayBlockKey, type TodayBundleKind,
} from '@flashcards/types';
import { ExamNotice } from './ExamNotice';
import { Icon } from './Icon';
import { useBusyAction } from './kit';
import type { Navigation, Route } from './navigation';
import { todayTones } from './palette';
import { radius, useUI } from './theme';
import { Text } from './Typography';
import { useExamPlan } from './useExamPlan';
import { useScreenNow } from './useScreenNow';
import { useTodayPicks } from './useTodayPicks';

/** Every bundle starts straight in a quiz: 리스트 고르기 for `list`, 4지선다 for the others. */
export const todayStart = (group: string, bundle: TodayBundleKind): Route => ({ type: 'today-quiz', group, bundle });

/** Decorative circles in the panel's top right corner. */
function PanelShapes({ kind, tone }: { kind: TodayBlockKey; tone: (typeof todayTones.light)[TodayBlockKey] }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.shapes}>
      <Svg width={128} height={128} viewBox="0 0 100 100">
        {kind === 'review' ? (
          <>
            <Circle cx={75} cy={25} r={60} fill={tone.shape1} />
            <Circle cx={75} cy={25} r={36} fill={tone.shape2} />
            <Circle cx={75} cy={25} r={15} fill={tone.shape3} />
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

interface TodayPanelProps {
  folder: string;
  block: TodayBlock;
  busy: boolean;
  onStart: (bundle: TodayBundleKind) => void;
  onMore: (kind: MoreKind) => void;
}

/** One block of a folder: how many cards are left, a button per quiz, and "더 풀기" once it is done. */
function TodayPanel({ folder, block, busy, onStart, onMore }: TodayPanelProps) {
  const { dark } = useUI();
  const { key: kind, title, total, left, done, status, note, bundles, more } = block;
  const tone = todayTones[dark ? 'dark' : 'light'][kind];
  return (
    <View style={[styles.panel, { backgroundColor: tone.bg }]}>
      <PanelShapes kind={kind} tone={tone} />
      <View>
        <Text accessibilityRole="header" style={[styles.title, { color: tone.ink }]}>{title}</Text>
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
            {status}
          </Text>
        </View>
        {note && <Text style={{ fontSize: 14, lineHeight: 21, color: tone.muted }}>{note}</Text>}
      </View>
      <View accessibilityRole="progressbar" accessibilityLabel={`${folder} ${title} 진행`} accessibilityValue={{ min: 0, max: total, now: total - left }}
        style={[styles.track, { backgroundColor: tone.track }]}>
        <View style={{ width: `${((total - left) / total) * 100}%`, height: '100%', borderRadius: radius.pill, backgroundColor: tone.bar }} />
      </View>
      <View style={{ gap: 8 }}>
        {bundles.map(({ kind: bundleKind, label, action, done: bundleDone }) => {
          const color = bundleDone ? tone.ink : tone.onButton;
          return (
            <Pressable
              key={bundleKind}
              accessibilityRole="button"
              accessibilityLabel={`${folder} ${TODAY_BUNDLE_LABEL[bundleKind]} ${action}`}
              onPress={() => onStart(bundleKind)}
              style={({ pressed }) => [styles.button, { backgroundColor: bundleDone ? tone.track : tone.button, opacity: pressed ? 0.85 : 1 }]}
            >
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, fontWeight: '700', color }}>
                {label}
              </Text>
              <Text style={{ fontSize: 16, fontWeight: '700', color }}>{action}</Text>
              <Icon name={bundleDone ? 'rotate' : 'play'} size={18} color={color} />
            </Pressable>
          );
        })}
        {more && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${folder} ${TODAY_BUNDLE_LABEL[more.kind]} ${more.label}`}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => onMore(more.kind)}
            style={({ pressed }) => [styles.button, { backgroundColor: tone.button, opacity: pressed || busy ? 0.85 : 1 }]}
          >
            <Text style={{ flex: 1, fontSize: 16, fontWeight: '700', color: tone.onButton }}>{more.label}</Text>
            <Icon name="plus" size={18} color={tone.onButton} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** The whole today tab: the exam countdown, then each folder's reviews and new cards. */
export function TodayBundles({ nav }: { nav: Navigation }) {
  const { s } = useUI();
  const { picks, groups, addMore } = useTodayPicks();
  const { plan } = useExamPlan();
  const now = useScreenNow();
  const [busy, run] = useBusyAction();
  const folders = useMemo(() => (picks ? todayFolders(picks, groups, plan, now) : []), [picks, groups, plan, now]);
  if (!picks) return null;
  return (
    <>
      <ExamNotice picks={picks} plan={plan} nav={nav} />
      {folders.length === 0 && (
        <View style={s.box}><Text style={s.muted}>오늘 볼 카드가 없어요. 폴더 설정에서 하루 장수를 확인해 보세요.</Text></View>
      )}
      {folders.map(({ key, title, blocks }) => (
        <View key={key} style={{ gap: 8, marginBottom: 12 }}>
          <Text accessibilityRole="header" style={s.h2}>{title}</Text>
          {blocks.map((block) => (
            <TodayPanel
              key={block.key}
              folder={title}
              block={block}
              busy={busy}
              onStart={(bundle) => nav.go(todayStart(key, bundle))}
              onMore={(kind) => { void run(async () => { if (await addMore(key, kind)) nav.go(todayStart(key, kind)); }); }}
            />
          ))}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  panel: { borderRadius: 28, padding: 14, gap: 8, overflow: 'hidden' },
  shapes: { position: 'absolute', top: 0, right: 0 },
  title: { fontSize: 18, lineHeight: 26, fontWeight: '700', letterSpacing: -0.4 },
  count: { fontSize: 38, lineHeight: 42, fontWeight: '700', letterSpacing: -2 },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  button: { minHeight: 44, borderRadius: 16, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
