import React from 'react';
import { View } from 'react-native';
import {
  RECALL_LEVEL_LABEL, recallLevel, recallLevelOfAverage, recallPercent, recallSummary, recallTone,
  type MemoryCard, type RecallLevel, type RecallTally,
} from '@flashcards/types';
import { radius, space, useUI, type Palette } from '../theme';
import { Text } from '../Typography';

/** Text and background colors for a recall level: red forgetting, yellow fading, green remembered, gray new. */
export function recallColors(colors: Palette, level: RecallLevel) {
  return {
    neutral: { color: colors.muted, background: colors.subtle },
    red: { color: colors.red, background: colors.dangerBg },
    yellow: { color: colors.caution, background: colors.cautionBg },
    green: { color: colors.success, background: colors.successBg },
  }[recallTone(level)];
}
/** Colors for a set's tally (gray when it has no rated cards). */
export const tallyColors = (colors: Palette, tally: RecallTally) => recallColors(colors, recallLevelOfAverage(tally.average));
export function Progress({
  tally,
  compact = false,
}: {
  tally: RecallTally;
  compact?: boolean;
}) {
  const { colors, s } = useUI();
  const percent = tally.average === undefined ? 0 : Math.min(100, Math.max(0, Math.round(tally.average)));
  const tone = tallyColors(colors, tally);
  const summary = recallSummary(tally);
  return (
    <View style={{ gap: 8 }}>
      {!compact && (
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <Text style={s.muted}>평균 기억 확률</Text>
          <Text style={[s.label, { color: tone.color }]}>{summary}</Text>
        </View>
      )}
      <View
        accessibilityRole="progressbar"
        accessibilityLabel="기억 확률"
        accessibilityValue={{
          min: 0,
          max: 100,
          now: percent,
          text: summary,
        }}
        style={{
          height: 6,
          borderRadius: radius.pill,
          backgroundColor: colors.track,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            height: 6,
            borderRadius: radius.pill,
            width: `${percent}%`,
            backgroundColor: tone.color,
          }}
        />
      </View>
    </View>
  );
}
/** A card's recall as a pill: `기억 확률 N%`, or `새 카드` before its first quiz answer. */
export function RecallBadge({ card, now }: { card: MemoryCard; now: number }) {
  const { colors, s } = useUI();
  const percent = recallPercent(card, now);
  const label = percent === undefined ? RECALL_LEVEL_LABEL.new : `기억 확률 ${percent}%`;
  const { color, background } = recallColors(colors, recallLevel(card, now));
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{ alignSelf: "flex-start", paddingHorizontal: space.sm, paddingVertical: space.xxs, borderRadius: radius.pill, backgroundColor: background }}
    >
      <Text style={[s.caption, { color, fontWeight: "600" }]}>{label}</Text>
    </View>
  );
}
