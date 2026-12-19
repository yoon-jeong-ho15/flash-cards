import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useUI, useThemedStyles, type Palette } from "./theme";
import { Text } from "./Typography";
import { Icon } from "./Icon";

interface QuizHeaderProps {
  title: string;
  /** What this quiz asks for, as shown next to the title. */
  mode: string;
  round: number;
  index: number;
  total: number;
  /** Whether the question on screen is answered; it then counts as progress. */
  answered: boolean;
  correctCount: number;
  onExit: () => void;
}

/** The top of a quiz question: exit, progress, and how the round is going. */
export function QuizHeader({ title, mode, round, index, total, answered, correctCount, onExit }: QuizHeaderProps) {
  const { colors, s } = useUI();
  const styles = useThemedStyles(createStyles);
  return (
    <>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="테스트 나가기" onPress={onExit} style={styles.smallButton}>
          <Icon name="close" size={22} color={colors.ink} />
        </Pressable>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel="테스트 진행"
          accessibilityValue={{ min: 0, max: total, now: index + 1 }}
          style={styles.track}
        >
          <View style={[styles.trackFill, { width: `${((index + (answered ? 1 : 0)) / total) * 100}%` }]} />
        </View>
        <Text accessibilityLiveRegion="polite" numberOfLines={1} style={styles.badge}>
          문제 {index + 1}/{total}
        </Text>
      </View>
      <View style={[s.row, styles.meta]}>
        <Text numberOfLines={1} style={[s.label, { flex: 1 }]}>
          {title} · {mode} · {round}회차
        </Text>
        <Text numberOfLines={1} style={[s.label, { color: colors.success, flexShrink: 0 }]}>정답 {correctCount}개</Text>
      </View>
    </>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  bar: { paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 12 },
  smallButton: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  track: { flex: 1, height: 6, borderRadius: 99, backgroundColor: colors.track, overflow: "hidden" },
  trackFill: { height: "100%", borderRadius: 99, backgroundColor: colors.primary },
  badge: {
    borderRadius: 10,
    backgroundColor: colors.pale,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 11,
    fontWeight: "700",
    color: colors.primary,
    overflow: "hidden",
    flexShrink: 0,
  },
  meta: { paddingHorizontal: 20, flexWrap: "nowrap" },
});
