import { radius, useUI, useThemedStyles, type Palette } from './theme';
import { Text } from './Typography';
import * as Haptics from 'expo-haptics';
import React from "react";
import { Pressable, StyleSheet, View } from 'react-native';
import type { TodaySource } from "@flashcards/types";
import { choiceQuiz, plainText } from "@flashcards/shared";
import { Attachment } from "./kit";
import { Icon } from "./Icon";
import { CardPreview } from "./CardPreview";
import { QuizQuestionCard } from "./QuizQuestionCard";
import { QuizScreen } from "./QuizScreen";
import { useQuizSession } from "./useQuizSession";
import { useQuizSource } from "./useQuizSource";

/** Multiple-choice test: the card's back is the question, and its front is picked among four. */
export function Quiz({
  setId,
  folderId,
  oftenWrong,
  today,
  onExit,
  onFinished,
}: {
  setId?: string;
  /** A whole folder; replaces setId. */
  folderId?: string;
  /** Asks only the folder's often-wrong cards. */
  oftenWrong?: boolean;
  /** Today's bundle; replaces setId. */
  today?: TodaySource;
  onExit: () => void;
  /** Called once when the result screen first shows. */
  onFinished?: () => void;
}) {
  const { colors, s } = useUI();
  const styles = useThemedStyles(createStyles);
  const source = useQuizSource(setId, today, folderId, oftenWrong);
  const quiz = useQuizSession(choiceQuiz, {
    cards: source.cards,
    onlyIds: source.onlyIds,
    answeredEarlier: source.answeredEarlier,
    onFinished,
  });
  const { byId, question, answer: chosen, answers, outcome, submit } = quiz;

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

  return (
    <QuizScreen
      source={source}
      quiz={quiz}
      mode="뜻 보고 고르기"
      requirement={
        oftenWrong && !source.onlyIds?.length
          ? "지금은 자주 틀리는 카드가 없어요."
          : "앞면이 서로 다른 카드가 2장 이상 있어야 테스트를 만들 수 있어요."
      }
      summary={outcome.wrong.length ? `${outcome.total}문제 중 ${outcome.correctCount}문제를 맞혔어요.` : "모든 문제의 정답을 골랐어요."}
      onDontKnow={giveUp}
      onExit={onExit}
      renderQuestion={(question, card) => (
        <>
          <QuizQuestionCard card={card} side="back" answered={chosen !== undefined} lapses={oftenWrong ? card.memory?.lapses : undefined} />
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
            {question.choiceIds.map((choiceId, i) => {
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
        </>
      )}
      renderWrong={(card) => {
        const picked = byId.get(answers[card.id]);
        const gaveUp = answers[card.id] === choiceQuiz.dontKnow;
        return (
          <View style={{ gap: 4 }}>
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
      }}
    />
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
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
});
