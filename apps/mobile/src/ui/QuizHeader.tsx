import React from "react";
import { StyleSheet, View } from "react-native";
import type { QuizHeaderProgress } from "@flashcards/shared";
import { QuizBar } from "./QuizBar";
import { useUI, useThemedStyles, type Palette } from "./theme";
import { Text } from "./Typography";

interface QuizHeaderProps {
  title: string;
  /** What this quiz asks for, as shown next to the title. */
  mode: string;
  round: number;
  progress: QuizHeaderProgress;
  /** Whether the question on screen is answered; it then counts as progress. */
  answered: boolean;
  onExit: () => void;
}

/** The top of a quiz question: exit, progress, and how the round is going. */
export function QuizHeader({ title, mode, round, progress, answered, onExit }: QuizHeaderProps) {
  const { position, total, correctCount, isCorrectThisVisitOnly } = progress;
  const { colors, s } = useUI();
  const styles = useThemedStyles(createStyles);
  return (
    <>
      <QuizBar label="테스트 진행" now={position} total={total} fraction={(position - (answered ? 0 : 1)) / total} onExit={onExit}>
        <Text accessibilityLiveRegion="polite" numberOfLines={1} style={styles.badge}>
          문제 {position}/{total}
        </Text>
      </QuizBar>
      <View style={[s.row, styles.meta]}>
        <Text numberOfLines={1} style={[s.label, { flex: 1 }]}>
          {title} · {mode} · {round}회차
        </Text>
        <Text numberOfLines={1} style={[s.label, { color: colors.success, flexShrink: 0 }]}>{isCorrectThisVisitOnly ? "이번 정답" : "정답"} {correctCount}개</Text>
      </View>
    </>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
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
