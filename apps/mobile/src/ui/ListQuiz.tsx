import { radius, useUI, useThemedStyles, type Palette } from './theme';
import { Text } from './Typography';
import * as Haptics from 'expo-haptics';
import React, { useState } from "react";
import { Pressable, StyleSheet, View } from 'react-native';
import { QUIZ_MODE_LABEL, isListAnswerCorrect, listAnswerCount, type TodaySource } from "@flashcards/types";
import { cardListItems, isListQuestionOutdated, listQuiz, plainText } from "@flashcards/shared";
import { Button } from "./kit";
import { Icon } from "./Icon";
import { QuizQuestionCard } from "./QuizQuestionCard";
import { QuizScreen } from "./QuizScreen";
import { useQuizSession } from "./useQuizSession";
import { useQuizSource } from "./useQuizSource";

/** "Pick every item" test: the card's front and how many items its back lists; pick them all among about fifteen. */
export function ListQuiz({
  setId,
  folderId,
  today,
  onExit,
  onFinished,
}: {
  setId?: string;
  /** A whole folder; replaces setId. */
  folderId?: string;
  /** Today's bundle; replaces setId. */
  today?: TodaySource;
  onExit: () => void;
  /** Called once when the result screen first shows. */
  onFinished?: () => void;
}) {
  const { colors, s } = useUI();
  const styles = useThemedStyles(createStyles);
  const source = useQuizSource(setId, today, folderId);
  const quiz = useQuizSession(listQuiz, {
    cards: source.cards,
    onlyIds: source.onlyIds,
    answeredEarlier: source.answeredEarlier,
    onFinished,
  });
  const { question, answer: submitted, answers, outcome, submit: submitAnswer } = quiz;
  // Picks not submitted yet; looking back at earlier questions keeps them.
  const [picked, setPicked] = useState<number[]>([]);
  const need = question ? listAnswerCount(question) : 0;
  const full = picked.length >= need;

  const toggle = (choice: number) => {
    if (!question || submitted) return;
    if (!picked.includes(choice) && picked.length >= need) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    void Haptics.selectionAsync().catch(() => {});
    setPicked((previous) => (previous.includes(choice) ? previous.filter((i) => i !== choice) : [...previous, choice]));
  };
  const submit = () => {
    if (!question || submitted || picked.length !== need) return;
    void Haptics.notificationAsync(
      isListAnswerCorrect(question, picked) ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
    ).catch(() => {});
    submitAnswer(picked);
    setPicked([]);
  };
  const giveUp = () => {
    void Haptics.selectionAsync().catch(() => {});
    submitAnswer(listQuiz.dontKnow);
    setPicked([]);
  };

  return (
    <QuizScreen
      source={source}
      quiz={quiz}
      mode={QUIZ_MODE_LABEL.list}
      requirement="뒷면에 항목을 한 줄씩 적은 카드가 여러 장 있어야 테스트를 만들 수 있어요."
      summary={outcome.wrong.length ? `${outcome.total}문제 중 ${outcome.correctCount}문제의 항목을 모두 골랐어요.` : "모든 문제의 항목을 빠짐없이 골랐어요."}
      onDontKnow={giveUp}
      onExit={onExit}
      onNewRound={() => setPicked([])}
      submitButton={<Button title={`확인 (${picked.length}/${need})`} icon="check" disabled={!full} onPress={submit} />}
      renderQuestion={(question, card) => {
        const mine = new Set(submitted ?? picked);
        const right = submitted ? isListAnswerCorrect(question, submitted) : false;
        return (
          <>
            <QuizQuestionCard card={card} side="front" answered={submitted !== undefined} itemCount={need} />
            <Text accessibilityLiveRegion="polite" style={[s.caption, { textAlign: "center" }]}>
              {submitted
                ? right
                  ? "정답이에요! 모든 항목을 골랐어요."
                  : submitted.length
                    ? "아쉬워요. 초록색이 정답 항목이에요."
                    : "괜찮아요. 초록색이 정답 항목이에요."
                : full
                  ? `${need}개를 모두 골랐어요. 확인을 눌러 주세요.`
                  : `이 카드에 속한 항목 ${need}개를 골라 주세요 (${picked.length}/${need})`}
            </Text>
            {submitted && isListQuestionOutdated(question, card) && (
              <Text accessibilityLiveRegion="polite" style={[s.caption, { textAlign: "center" }]}>
                카드를 수정했어요. 보기에는 다음 테스트부터 반영돼요.
              </Text>
            )}
            <View accessibilityLabel="보기" style={{ gap: 8 }}>
              {question.choices.map((choice, at) => {
                const selected = mine.has(at);
                const state = !submitted
                  ? selected ? "selected" : "idle"
                  : choice.correct
                    ? selected ? "correct" : "missed"
                    : selected ? "wrong" : "dim";
                return (
                  <Pressable
                    key={at}
                    accessibilityRole="checkbox"
                    accessibilityLabel={`${choice.text}${state === "correct" ? ", 정답" : state === "missed" ? ", 놓친 정답" : state === "wrong" ? ", 오답" : ""}`}
                    accessibilityState={{ checked: selected, disabled: Boolean(submitted) }}
                    disabled={Boolean(submitted)}
                    onPress={() => toggle(at)}
                    style={({ pressed }) => [
                      styles.choice,
                      pressed && { backgroundColor: colors.subtle },
                      state === "idle" && full && { opacity: 0.6 },
                      state === "selected" && { borderColor: colors.primary, backgroundColor: colors.pale },
                      state === "correct" && { borderColor: colors.success, backgroundColor: colors.successBg },
                      state === "missed" && { borderColor: colors.success, borderStyle: "dashed" },
                      state === "wrong" && { borderColor: colors.red, backgroundColor: colors.dangerBg },
                      state === "dim" && { opacity: 0.45 },
                    ]}
                  >
                    <View
                      style={[
                        styles.box,
                        state === "selected" && { borderColor: colors.primary, backgroundColor: colors.primary },
                        state === "correct" && { borderColor: colors.success, backgroundColor: colors.success },
                        state === "missed" && { borderColor: colors.success },
                        state === "wrong" && { borderColor: colors.red, backgroundColor: colors.red },
                      ]}
                    >
                      {state === "selected" || state === "correct" ? (
                        <Icon name="check" size={14} color={state === "correct" ? colors.onSuccess : colors.card} />
                      ) : state === "missed" ? (
                        <Icon name="check" size={14} color={colors.success} />
                      ) : state === "wrong" ? (
                        <Icon name="close" size={14} color={colors.card} />
                      ) : null}
                    </View>
                    <Text style={[s.text, { flex: 1 }]}>{choice.text}</Text>
                    {state === "missed" && <Text style={[s.label, { color: colors.success }]}>놓침</Text>}
                  </Pressable>
                );
              })}
            </View>
          </>
        );
      }}
      renderWrong={(card, q) => {
        const mine = new Set(answers[card.id]);
        // Without its question, only the card's items are left to show.
        const choices = q?.choices ?? cardListItems(card).map((text) => ({ text, correct: true }));
        const hits = choices.filter((c, at) => c.correct && mine.has(at)).length;
        return (
          <View style={{ gap: 6 }}>
            <View style={[s.row, { flexWrap: "nowrap", alignItems: "baseline", gap: 8 }]}>
              <Text style={[s.text, { flexShrink: 1, fontWeight: "600" }]}>
                {plainText(card.termRichText) || "이미지 카드"}
              </Text>
              <Text style={[s.muted, { fontSize: 12, flexShrink: 0 }]}>{q && (mine.size ? `${listAnswerCount(q)}개 중 ${hits}개 맞힘` : "모르겠어요")}</Text>
            </View>
            {choices.map((choice, at) => {
              if (!choice.correct && !mine.has(at)) return null;
              const color = !choice.correct ? colors.red : !q || mine.has(at) ? colors.success : colors.warm;
              return (
                <View key={at} style={[s.row, { flexWrap: "nowrap", alignItems: "flex-start", gap: 6 }]}>
                  <Icon name={choice.correct ? "check" : "close"} size={16} color={color} />
                  <Text style={[s.muted, { flex: 1, color }]}>
                    {choice.correct ? choice.text : `내 답: ${choice.text}`}
                    {q && choice.correct && !mine.has(at) ? "  (놓침)" : ""}
                  </Text>
                </View>
              );
            })}
          </View>
        );
      }}
    />
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: "transparent",
    backgroundColor: colors.card,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
});
