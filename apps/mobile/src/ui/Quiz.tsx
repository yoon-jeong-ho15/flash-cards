import { radius, useUI, useThemedStyles, type Palette } from './theme';
import { Text } from './Typography';
import * as Haptics from 'expo-haptics';
import React, { useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { buildQuiz, canBuildQuiz, claimFirstAnswer, reconcileQuiz, type QuizQuestion } from "@flashcards/types";
import { cardListItems, plainText, quizFrontKey } from "../core/content";
import { store } from "../platform/runtime";
import { Attachment, Button, NoticeDialog, showError } from "./kit";
import { Icon } from "./Icon";
import { CardPreview } from "./SetDetail";
import { ResultRing } from "./Study";
import { useFinishedOnce, useQuizSource } from "./useQuizSource";
import type { TodaySource } from "./Study";

/** Multiple-choice test: the card's back is the question, and its front is picked among four. */
export function Quiz({
  setId,
  today,
  onExit,
  onFinished,
}: {
  setId?: string;
  /** Today's bundle; replaces setId. */
  today?: TodaySource;
  onExit: () => void;
  /** Called once when the result screen first shows. */
  onFinished?: () => void;
}) {
  const { colors, s } = useUI();
  const styles = useThemedStyles(createStyles);
  const { title, own, onlyIds: askIds, backLabel } = useQuizSource(setId, today);
  const [questions, setQuestions] = useState<QuizQuestion[]>(() => buildQuiz(own, quizFrontKey, { onlyIds: askIds }));
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [round, setRound] = useState(1);
  // Cards already scored while this screen is open, across retry rounds and restarts.
  const scored = useRef(new Set<string>());

  const byId = useMemo(() => new Map(own.map((card) => [card.id, card])), [own]);
  // Cards deleted on another device drop out instead of leaving a broken question.
  const live = useMemo(() => reconcileQuiz(questions, new Set(byId.keys())), [questions, byId]);
  const finished = index >= live.length;
  const question = finished ? undefined : live[index];
  const chosen = question ? answers[question.cardId] : undefined;
  const correctCount = live.filter((q) => answers[q.cardId] === q.cardId).length;
  const wrong = live.filter((q) => answers[q.cardId] !== undefined && answers[q.cardId] !== q.cardId);

  const restart = (onlyIds?: string[]) => {
    setQuestions(buildQuiz(own, quizFrontKey, { onlyIds: onlyIds ?? askIds }));
    setAnswers({});
    setIndex(0);
    setRound((value) => (onlyIds ? value + 1 : 1));
  };
  const choose = (choiceId: string) => {
    if (!question || chosen) return;
    const correct = choiceId === question.cardId;
    void Haptics.notificationAsync(
      correct ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
    ).catch(() => {});
    setAnswers((previous) => ({ ...previous, [question.cardId]: choiceId }));
    // Only a card's first answer on this screen counts toward familiarity.
    if (claimFirstAnswer(scored.current, question.cardId)) {
      const card = byId.get(question.cardId);
      void store
        .recordFamiliarity(question.cardId, { kind: "choice", correct }, !!card && cardListItems(card).length > 0)
        .catch(showError);
    }
  };

  useFinishedOnce(finished && live.length > 0, onFinished);

  if (title === undefined)
    return <NoticeDialog title="세트를 찾을 수 없어요" buttons={[{ text: "테스트 나가기", onPress: onExit }]} />;
  if (!canBuildQuiz(own, quizFrontKey) || !live.length)
    return (
      <NoticeDialog
        title="테스트할 카드가 부족해요"
        message="앞면이 서로 다른 카드가 2장 이상 있어야 테스트를 만들 수 있어요."
        buttons={[{ text: backLabel, onPress: onExit }]}
      />
    );

  if (finished) {
    const total = live.length;
    const percent = total ? Math.round((correctCount / total) * 100) : 0;
    return (
      <ScrollView contentContainerStyle={[s.page, { paddingTop: 40, gap: 24 }]}>
        <View style={{ alignItems: "center", gap: 18 }}>
          <ResultRing percent={percent} label={`${correctCount}/${total}`} caption="정답" />
          <View style={{ alignItems: "center", gap: 6 }}>
            <Text style={s.label}>{title} · 테스트 {round}회차</Text>
            <Text style={[s.title, { textAlign: "center" }]}>
              {wrong.length ? "테스트를 마쳤어요" : "모두 맞혔어요!"}
            </Text>
            <Text style={[s.muted, { textAlign: "center" }]}>
              {wrong.length ? `${total}문제 중 ${correctCount}문제를 맞혔어요.` : "모든 문제의 정답을 골랐어요."}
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
            <Text style={[s.h2, { fontSize: 20, color: colors.warm }]}>{wrong.length}개</Text>
          </View>
        </View>
        {wrong.length > 0 && (
          <View style={{ gap: 10 }}>
            <Text accessibilityRole="header" style={s.h2}>틀린 문제</Text>
            <View style={styles.reviewList}>
              {wrong.map((q, i) => {
                const card = byId.get(q.cardId)!;
                const picked = byId.get(answers[q.cardId]);
                return (
                  <View key={q.cardId} style={[styles.reviewRow, i > 0 && styles.reviewDivider]}>
                    <Text numberOfLines={2} style={s.muted}>{plainText(card.definitionRichText) || "내용 없음"}</Text>
                    <View style={[s.row, { flexWrap: "nowrap", alignItems: "flex-start", gap: 6 }]}>
                      <Icon name="check" size={16} color={colors.success} />
                      <Text style={[s.text, { flex: 1, fontWeight: "600", color: colors.success }]}>
                        {plainText(card.termRichText) || "이미지 카드"}
                      </Text>
                    </View>
                    {picked && (
                      <View style={[s.row, { flexWrap: "nowrap", alignItems: "flex-start", gap: 6 }]}>
                        <Icon name="close" size={16} color={colors.red} />
                        <Text style={[s.muted, { flex: 1, color: colors.red }]}>
                          내 답: {plainText(picked.termRichText) || "이미지 카드"}
                        </Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </View>
        )}
        <View style={{ gap: 10 }}>
          <Button
            title="틀린 문제 다시 풀기"
            icon="rotate"
            disabled={!wrong.length}
            onPress={() => restart(wrong.map((q) => q.cardId))}
          />
          <Button title="전체 다시 풀기" icon="rotate" tone="secondary" onPress={() => restart()} />
          <Button title={backLabel} icon="back" tone="secondary" onPress={onExit} />
        </View>
      </ScrollView>
    );
  }

  const card = byId.get(question!.cardId)!;
  const isLast = index === live.length - 1;
  return (
    <>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <View style={styles.bar}>
          <Pressable accessibilityRole="button" accessibilityLabel="테스트 나가기" onPress={onExit} style={styles.smallButton}>
            <Icon name="close" size={22} color={colors.ink} />
          </Pressable>
          <View
            accessibilityRole="progressbar"
            accessibilityLabel="테스트 진행"
            accessibilityValue={{ min: 0, max: live.length, now: index + 1 }}
            style={styles.track}
          >
            <View style={[styles.trackFill, { width: `${((index + (chosen ? 1 : 0)) / live.length) * 100}%` }]} />
          </View>
          <Text accessibilityLiveRegion="polite" numberOfLines={1} style={styles.badge}>
            문제 {index + 1}/{live.length}
          </Text>
        </View>
        <View style={[s.row, styles.meta]}>
          <Text numberOfLines={1} style={[s.label, { flex: 1 }]}>
            {title} · 뜻 보고 고르기 · {round}회차
          </Text>
          <Text numberOfLines={1} style={[s.label, { color: colors.success, flexShrink: 0 }]}>정답 {correctCount}개</Text>
        </View>
        <View style={styles.page}>
          <View accessibilityLabel="문제" style={styles.question}>
            <Text style={styles.questionTag}>뜻</Text>
            <Attachment url={card.backImageUrl || card.imageUrl} />
            <CardPreview html={card.definitionRichText} />
          </View>
          <Text accessibilityLiveRegion="polite" style={[s.caption, { textAlign: "center" }]}>
            {chosen ? (chosen === card.id ? "정답이에요!" : "아쉬워요. 정답을 확인해 보세요.") : "알맞은 앞면을 골라 주세요"}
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
        <Button
          title={isLast ? "결과 보기" : "다음 문제"}
          icon="arrow"
          iconPosition="end"
          disabled={!chosen}
          onPress={() => setIndex((value) => value + 1)}
        />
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
  dock: { width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 20, paddingTop: 8, paddingBottom: 14 },
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: radius.card, padding: 14, gap: 2 },
  reviewList: { backgroundColor: colors.card, borderRadius: radius.card, overflow: "hidden" },
  reviewRow: { gap: 4, paddingHorizontal: 16, paddingVertical: 12 },
  reviewDivider: { borderTopWidth: 1, borderColor: colors.border },
});
