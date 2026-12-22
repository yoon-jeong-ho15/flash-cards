import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { radius, useUI, useThemedStyles, type Palette } from "./theme";
import { Text } from "./Typography";
import { Button } from "./kit";
import { ResultRing } from "./ResultRing";

interface QuizResultProps {
  title: string;
  round: number;
  total: number;
  correctCount: number;
  wrongCount: number;
  /** One line under the headline. */
  summary: string;
  backLabel: string;
  /** Back to the last question, to look at it again or edit its card. */
  onPrevious: () => void;
  onRetryWrong: () => void;
  onRestartAll: () => void;
  onExit: () => void;
  /** One row per wrong question; each quiz shows its answers its own way. */
  children: React.ReactNode;
}

/** The end of a quiz round: the score, the wrong questions, and ways to go again. */
export function QuizResult({
  title,
  round,
  total,
  correctCount,
  wrongCount,
  summary,
  backLabel,
  onPrevious,
  onRetryWrong,
  onRestartAll,
  onExit,
  children,
}: QuizResultProps) {
  const { colors, s } = useUI();
  const styles = useThemedStyles(createStyles);
  const percent = total ? Math.round((correctCount / total) * 100) : 0;
  return (
    <ScrollView contentContainerStyle={[s.page, { paddingTop: 40, gap: 24 }]}>
      <View style={{ alignItems: "center", gap: 18 }}>
        <ResultRing percent={percent} label={`${correctCount}/${total}`} caption="정답" />
        <View style={{ alignItems: "center", gap: 6 }}>
          <Text style={s.label}>{title} · 테스트 {round}회차</Text>
          <Text style={[s.title, { textAlign: "center" }]}>
            {wrongCount ? "테스트를 마쳤어요" : "모두 맞혔어요!"}
          </Text>
          <Text style={[s.muted, { textAlign: "center" }]}>
            {summary}
          </Text>
        </View>
      </View>
      <View style={[s.row, { flexWrap: "nowrap", gap: 10 }]}>
        <View style={styles.stat}>
          <Text style={s.muted}>맞힌 문제</Text>
          <Text style={[s.h2, { fontSize: 20, color: colors.success }]}>{correctCount}개</Text>
        </View>
        <View style={styles.stat}>
          <Text style={s.muted}>틀린 문제</Text>
          <Text style={[s.h2, { fontSize: 20, color: colors.warm }]}>{wrongCount}개</Text>
        </View>
      </View>
      {wrongCount > 0 && (
        <View style={{ gap: 10 }}>
          <Text accessibilityRole="header" style={s.h2}>틀린 문제</Text>
          <View style={styles.reviewList}>
            {children}
          </View>
        </View>
      )}
      <View style={{ gap: 10 }}>
        <Button
          title="틀린 문제 다시 풀기"
          icon="rotate"
          disabled={!wrongCount}
          onPress={onRetryWrong}
        />
        <Button title="전체 다시 풀기" icon="rotate" tone="secondary" onPress={onRestartAll} />
        <Button title="마지막 문제로 돌아가기" tone="secondary" onPress={onPrevious} />
        <Button title={backLabel} icon="back" tone="secondary" onPress={onExit} />
      </View>
    </ScrollView>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: radius.card, padding: 14, gap: 2 },
  reviewList: { backgroundColor: colors.card, borderRadius: radius.card, overflow: "hidden" },
});
