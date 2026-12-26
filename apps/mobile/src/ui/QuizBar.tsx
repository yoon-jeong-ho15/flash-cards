import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useUI, useThemedStyles, type Palette } from "./theme";
import { Icon } from "./Icon";

interface QuizBarProps {
  /** What the progress bar measures, for screen readers. */
  label: string;
  /** Where it stands, for screen readers. */
  now: number;
  total: number;
  /** The filled part of the bar, 0 to 1. */
  fraction: number;
  onExit: () => void;
  /** Shown at the end of the bar. */
  children?: React.ReactNode;
}

/** The top line of a quiz, from its loading screen on: the exit button and a progress bar. */
export function QuizBar({ label, now, total, fraction, onExit, children }: QuizBarProps) {
  const { colors } = useUI();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.bar}>
      <Pressable accessibilityRole="button" accessibilityLabel="테스트 나가기" onPress={onExit} style={styles.smallButton}>
        <Icon name="close" size={22} color={colors.ink} />
      </Pressable>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: total, now }}
        style={styles.track}
      >
        <View style={[styles.trackFill, { width: `${fraction * 100}%` }]} />
      </View>
      {children}
    </View>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  bar: { paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 12 },
  smallButton: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  track: { flex: 1, height: 6, borderRadius: 99, backgroundColor: colors.track, overflow: "hidden" },
  trackFill: { height: "100%", borderRadius: 99, backgroundColor: colors.primary },
});
