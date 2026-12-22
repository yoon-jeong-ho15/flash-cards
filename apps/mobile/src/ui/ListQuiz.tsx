import { radius, useUI, useThemedStyles, type Palette } from './theme';
import { Text } from './Typography';
import * as Haptics from 'expo-haptics';
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { isListAnswerCorrect, listAnswerCount, type TodaySource } from "@flashcards/types";
import { isListQuestionOutdated, listQuiz, plainText } from "@flashcards/shared";
import { Attachment, Button, NoticeDialog } from "./kit";
import { Icon } from "./Icon";
import { CardPreview } from "./CardPreview";
import { PreviousQuestionButton } from "./PreviousQuestionButton";
import { QuizCardEdit } from "./QuizCardEdit";
import { QuizHeader } from "./QuizHeader";
import { QuizResult } from "./QuizResult";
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
  const { title, own, onlyIds, backLabel } = useQuizSource(setId, today, folderId);
  const {
    byId,
    questions,
    index,
    round,
    finished,
    question,
    answer: submitted,
    answers,
    correctCount,
    wrong,
    submit: submitAnswer,
    next,
    previous,
    retryWrong,
    restartAll,
  } = useQuizSession(listQuiz, { cards: own, onlyIds, onFinished });
  // Picks not submitted yet; looking back at earlier questions keeps them.
  const [picked, setPicked] = useState<number[]>([]);
  const need = question ? listAnswerCount(question) : 0;

  const again = (start: () => void) => {
    setPicked([]);
    start();
  };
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

  if (title === undefined)
    return <NoticeDialog title="테스트할 자료를 찾을 수 없어요" buttons={[{ text: "테스트 나가기", onPress: onExit }]} />;
  if (!questions.length)
    return (
      <NoticeDialog
        title="테스트할 카드가 부족해요"
        message="뒷면에 항목을 한 줄씩 적은 카드가 여러 장 있어야 테스트를 만들 수 있어요."
        buttons={[{ text: backLabel, onPress: onExit }]}
      />
    );

  if (finished)
    return (
      <QuizResult
        title={title}
        round={round}
        total={questions.length}
        correctCount={correctCount}
        wrongCount={wrong.length}
        summary={wrong.length ? `${questions.length}문제 중 ${correctCount}문제의 항목을 모두 골랐어요.` : "모든 문제의 항목을 빠짐없이 골랐어요."}
        backLabel={backLabel}
        onPrevious={previous}
        onRetryWrong={() => again(retryWrong)}
        onRestartAll={() => again(restartAll)}
        onExit={onExit}
      >
        {wrong.map((q, i) => {
          const card = byId.get(q.cardId)!;
          const mine = new Set(answers[q.cardId]);
          const hits = q.choices.filter((c, at) => c.correct && mine.has(at)).length;
          return (
            <View key={q.cardId} style={[styles.reviewRow, i > 0 && styles.reviewDivider]}>
              <View style={[s.row, { flexWrap: "nowrap", alignItems: "baseline", gap: 8 }]}>
                <Text style={[s.text, { flexShrink: 1, fontWeight: "600" }]}>
                  {plainText(card.termRichText) || "이미지 카드"}
                </Text>
                <Text style={[s.muted, { fontSize: 12, flexShrink: 0 }]}>{mine.size ? `${listAnswerCount(q)}개 중 ${hits}개 맞힘` : "모르겠어요"}</Text>
              </View>
              {q.choices.map((choice, at) => {
                if (!choice.correct && !mine.has(at)) return null;
                const color = !choice.correct ? colors.red : mine.has(at) ? colors.success : colors.warm;
                return (
                  <View key={at} style={[s.row, { flexWrap: "nowrap", alignItems: "flex-start", gap: 6 }]}>
                    <Icon name={choice.correct ? "check" : "close"} size={16} color={color} />
                    <Text style={[s.muted, { flex: 1, color }]}>
                      {choice.correct ? choice.text : `내 답: ${choice.text}`}
                      {choice.correct && !mine.has(at) ? "  (놓침)" : ""}
                    </Text>
                  </View>
                );
              })}
            </View>
          );
        })}
      </QuizResult>
    );

  const card = byId.get(question!.cardId)!;
  const isLast = index === questions.length - 1;
  const mine = new Set(submitted ?? picked);
  const right = submitted ? isListAnswerCorrect(question!, submitted) : false;
  const full = picked.length >= need;
  return (
    <>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <QuizHeader
          title={title}
          mode="항목 모두 고르기"
          round={round}
          index={index}
          total={questions.length}
          answered={submitted !== undefined}
          correctCount={correctCount}
          onExit={onExit}
        />
        <View style={styles.page}>
          <View accessibilityLabel={`문제, 항목 ${need}개`} style={styles.question}>
            <View style={[s.row, { flexWrap: "nowrap", justifyContent: "space-between" }]}>
              <Text style={styles.questionTag}>앞면</Text>
              <View style={[s.row, { flexWrap: "nowrap" }]}>
                <Text style={styles.count}>({need})</Text>
                {submitted && <QuizCardEdit key={card.id} card={card} />}
              </View>
            </View>
            {card.frontImageUrl ? <Attachment url={card.frontImageUrl} /> : null}
            <CardPreview html={card.termRichText} />
          </View>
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
          {submitted && isListQuestionOutdated(question!, card) && (
            <Text accessibilityLiveRegion="polite" style={[s.caption, { textAlign: "center" }]}>
              카드를 수정했어요. 보기에는 다음 테스트부터 반영돼요.
            </Text>
          )}
          <View accessibilityLabel="보기" style={{ gap: 8 }}>
            {question!.choices.map((choice, at) => {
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
        </View>
      </ScrollView>
      <View style={styles.dock}>
        <PreviousQuestionButton disabled={index === 0} onPress={previous} />
        <View style={styles.dockSide}>
          <Button title="모르겠어요" tone="secondary" disabled={Boolean(submitted)} onPress={giveUp} />
        </View>
        <View style={styles.dockMain}>
          {submitted ? (
            <Button title={isLast ? "결과 보기" : "다음 문제"} icon="arrow" iconPosition="end" onPress={next} />
          ) : (
            <Button title={`확인 (${picked.length}/${need})`} icon="check" disabled={!full} onPress={submit} />
          )}
        </View>
      </View>
    </>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  page: { width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16, gap: 14 },
  question: {
    backgroundColor: colors.card,
    borderRadius: 28,
    padding: 22,
    gap: 12,
    minHeight: 120,
    boxShadow: `0px 16px 40px ${colors.shadowSoft}`,
  },
  questionTag: {
    alignSelf: "flex-start",
    borderRadius: 9,
    overflow: "hidden",
    paddingHorizontal: 13,
    paddingVertical: 6,
    fontSize: 11,
    fontWeight: "700",
    color: colors.primary,
    backgroundColor: colors.pale,
  },
  count: {
    borderRadius: 99,
    overflow: "hidden",
    paddingHorizontal: 12,
    paddingVertical: 4,
    fontSize: 13,
    fontWeight: "700",
    color: colors.card,
    backgroundColor: colors.ink,
  },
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
  dock: { flexDirection: "row", gap: 10, width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 20, paddingTop: 8, paddingBottom: 14 },
  // "모르겠어요" keeps its place after answering, so a double tap never lands on the other button.
  dockSide: { flex: 2 },
  dockMain: { flex: 3 },
  reviewRow: { gap: 6, paddingHorizontal: 16, paddingVertical: 12 },
  reviewDivider: { borderTopWidth: 1, borderColor: colors.border },
});
