import { radius, useUI, useThemedStyles, type Palette } from './theme';
import { Text } from './Typography';
import * as Haptics from 'expo-haptics';
import React from "react";
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { TodaySource } from "@flashcards/types";
import { choiceQuiz, plainText } from "@flashcards/shared";
import { Attachment, Button, NoticeDialog } from "./kit";
import { Icon } from "./Icon";
import { CardPreview } from "./CardPreview";
import { PreviousQuestionButton } from "./PreviousQuestionButton";
import { QuizCardEdit } from "./QuizCardEdit";
import { QuizHeader } from "./QuizHeader";
import { QuizResult } from "./QuizResult";
import { useQuizSession } from "./useQuizSession";
import { useQuizSource } from "./useQuizSource";

/** Multiple-choice test: the card's back is the question, and its front is picked among four. */
export function Quiz({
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
    answer: chosen,
    answers,
    correctCount,
    wrong,
    submit,
    next,
    previous,
    retryWrong,
    restartAll,
  } = useQuizSession(choiceQuiz, { cards: own, onlyIds, onFinished });

  const choose = (choiceId: string) => {
    if (!question || chosen) return;
    const correct = choiceId === question.cardId;
    void Haptics.notificationAsync(
      correct ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
    ).catch(() => {});
    submit(choiceId);
  };
  const giveUp = () => {
    void Haptics.selectionAsync().catch(() => {});
    submit(choiceQuiz.dontKnow);
  };

  if (title === undefined)
    return <NoticeDialog title="테스트할 자료를 찾을 수 없어요" buttons={[{ text: "테스트 나가기", onPress: onExit }]} />;
  if (!questions.length)
    return (
      <NoticeDialog
        title="테스트할 카드가 부족해요"
        message="앞면이 서로 다른 카드가 2장 이상 있어야 테스트를 만들 수 있어요."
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
        summary={wrong.length ? `${questions.length}문제 중 ${correctCount}문제를 맞혔어요.` : "모든 문제의 정답을 골랐어요."}
        backLabel={backLabel}
        onPrevious={previous}
        onRetryWrong={retryWrong}
        onRestartAll={restartAll}
        onExit={onExit}
      >
        {wrong.map((q, i) => {
          const card = byId.get(q.cardId)!;
          const picked = byId.get(answers[q.cardId]);
          const gaveUp = answers[q.cardId] === choiceQuiz.dontKnow;
          return (
            <View key={q.cardId} style={[styles.reviewRow, i > 0 && styles.reviewDivider]}>
              <Text numberOfLines={2} style={s.muted}>{plainText(card.definitionRichText) || "내용 없음"}</Text>
              <View style={[s.row, { flexWrap: "nowrap", alignItems: "flex-start", gap: 6 }]}>
                <Icon name="check" size={16} color={colors.success} />
                <Text style={[s.text, { flex: 1, fontWeight: "600", color: colors.success }]}>
                  {plainText(card.termRichText) || "이미지 카드"}
                </Text>
              </View>
              {(picked || gaveUp) && (
                <View style={[s.row, { flexWrap: "nowrap", alignItems: "flex-start", gap: 6 }]}>
                  <Icon name="close" size={16} color={colors.red} />
                  <Text style={[s.muted, { flex: 1, color: colors.red }]}>
                    내 답: {picked ? plainText(picked.termRichText) || "이미지 카드" : "모르겠어요"}
                  </Text>
                </View>
              )}
            </View>
          );
        })}
      </QuizResult>
    );

  const card = byId.get(question!.cardId)!;
  const isLast = index === questions.length - 1;
  return (
    <>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <QuizHeader
          title={title}
          mode="뜻 보고 고르기"
          round={round}
          index={index}
          total={questions.length}
          answered={chosen !== undefined}
          correctCount={correctCount}
          onExit={onExit}
        />
        <View style={styles.page}>
          <View accessibilityLabel="문제" style={styles.question}>
            <View style={[s.row, { flexWrap: "nowrap", justifyContent: "space-between" }]}>
              <Text style={styles.questionTag}>뜻</Text>
              {chosen && <QuizCardEdit key={card.id} card={card} />}
            </View>
            <Attachment url={card.backImageUrl || card.imageUrl} />
            <CardPreview html={card.definitionRichText} />
          </View>
          <Text accessibilityLiveRegion="polite" style={[s.caption, { textAlign: "center" }]}>
            {!chosen
              ? "알맞은 앞면을 골라 주세요"
              : chosen === card.id
                ? "정답이에요!"
                : chosen === choiceQuiz.dontKnow
                  ? "괜찮아요. 정답을 확인해 보세요."
                  : "아쉬워요. 정답을 확인해 보세요."}
          </Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="보기" style={{ gap: 10 }}>
            {question!.choiceIds.map((choiceId, i) => {
              const choice = byId.get(choiceId)!;
              const isAnswer = choiceId === card.id;
              const state = !chosen ? "idle" : isAnswer ? "correct" : choiceId === chosen ? "wrong" : "dim";
              return (
                <Pressable
                  key={choiceId}
                  accessibilityRole="radio"
                  accessibilityLabel={`${i + 1}번, ${plainText(choice.termRichText) || "이미지 카드"}${state === "correct" ? ", 정답" : state === "wrong" ? ", 오답" : ""}`}
                  accessibilityState={{ checked: chosen === choiceId, disabled: Boolean(chosen) }}
                  disabled={Boolean(chosen)}
                  onPress={() => choose(choiceId)}
                  style={({ pressed }) => [
                    styles.choice,
                    pressed && { backgroundColor: colors.subtle },
                    state === "correct" && { borderColor: colors.success, backgroundColor: colors.successBg },
                    state === "wrong" && { borderColor: colors.red, backgroundColor: colors.dangerBg },
                    state === "dim" && { opacity: 0.5 },
                  ]}
                >
                  <View
                    style={[
                      styles.number,
                      state === "correct" && { backgroundColor: colors.success },
                      state === "wrong" && { backgroundColor: colors.red },
                    ]}
                  >
                    {state === "correct" ? (
                      <Icon name="check" size={15} color={colors.onSuccess} />
                    ) : state === "wrong" ? (
                      <Icon name="close" size={15} color={colors.card} />
                    ) : (
                      <Text style={[s.label, { fontSize: 12 }]}>{i + 1}</Text>
                    )}
                  </View>
                  {/* Images inside a choice select it rather than opening the original. */}
                  <View pointerEvents="none" style={{ flex: 1, gap: 6 }}>
                    {choice.frontImageUrl ? <Attachment url={choice.frontImageUrl} /> : null}
                    <CardPreview html={choice.termRichText} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      </ScrollView>
      <View style={styles.dock}>
        <PreviousQuestionButton disabled={index === 0} onPress={previous} />
        <View style={styles.dockSide}>
          <Button title="모르겠어요" tone="secondary" disabled={Boolean(chosen)} onPress={giveUp} />
        </View>
        <View style={styles.dockMain}>
          <Button
            title={isLast ? "결과 보기" : "다음 문제"}
            icon="arrow"
            iconPosition="end"
            disabled={!chosen}
            onPress={next}
          />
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
    minHeight: 140,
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
    color: colors.success,
    backgroundColor: colors.successBg,
  },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: "transparent",
    backgroundColor: colors.card,
  },
  number: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.subtle },
  dock: { flexDirection: "row", gap: 10, width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 20, paddingTop: 8, paddingBottom: 14 },
  // "모르겠어요" keeps its place after answering, so a double tap never lands on the other button.
  dockSide: { flex: 2 },
  dockMain: { flex: 3 },
  reviewRow: { gap: 4, paddingHorizontal: 16, paddingVertical: 12 },
  reviewDivider: { borderTopWidth: 1, borderColor: colors.border },
});
