import { radius, useUI, useThemedStyles, type Palette } from './theme';
import { Text } from './Typography';
import * as Haptics from 'expo-haptics';
import React, { useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  buildListQuiz,
  canBuildListQuiz,
  claimFirstAnswer,
  isListAnswerCorrect,
  listAnswerCount,
  listQuizAnswer,
  reconcileListQuiz,
  type ListQuizQuestion,
} from "@flashcards/types";
import { cardListItems, plainText, quizFrontKey } from "../core/content";
import { store } from "../platform/runtime";
import { Attachment, Button, NoticeDialog, showError } from "./kit";
import { Icon } from "./Icon";
import { CardPreview } from "./SetDetail";
import { ResultRing } from "./Study";
import { useFinishedOnce, useQuizSource, type TodaySource } from "./useQuizSource";

const source = { items: cardListItems, frontKey: quizFrontKey };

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
  const { title, own, onlyIds: askIds, backLabel } = useQuizSource(setId, today, folderId);
  const [questions, setQuestions] = useState<ListQuizQuestion[]>(() => buildListQuiz(own, source, { onlyIds: askIds }));
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  // Submitted picks per card; a question is answered once it has an entry here.
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [round, setRound] = useState(1);
  // Cards already scored while this screen is open, across retry rounds and restarts.
  const scored = useRef(new Set<string>());

  const byId = useMemo(() => new Map(own.map((card) => [card.id, card])), [own]);
  // Cards deleted on another device drop out instead of leaving a broken question.
  const live = useMemo(() => reconcileListQuiz(questions, new Set(byId.keys())), [questions, byId]);
  const finished = index >= live.length;
  const question = finished ? undefined : live[index];
  const need = question ? listAnswerCount(question) : 0;
  const submitted = question ? answers[question.cardId] : undefined;
  const isRight = (q: ListQuizQuestion) => answers[q.cardId] !== undefined && isListAnswerCorrect(q, answers[q.cardId]);
  const correctCount = live.filter(isRight).length;
  const wrong = live.filter((q) => answers[q.cardId] !== undefined && !isRight(q));

  const restart = (onlyIds?: string[]) => {
    setQuestions(buildListQuiz(own, source, { onlyIds: onlyIds ?? askIds }));
    setAnswers({});
    setPicked([]);
    setIndex(0);
    setRound((value) => (onlyIds ? value + 1 : 1));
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
    setAnswers((previous) => ({ ...previous, [question.cardId]: picked }));
    // Only a card's first answer on this screen counts toward the card's memory.
    if (claimFirstAnswer(scored.current, question.cardId)) void store.recordReview(question.cardId, listQuizAnswer(question, picked)).catch(showError);
  };
  const next = () => {
    setPicked([]);
    setIndex((value) => value + 1);
  };

  useFinishedOnce(finished && live.length > 0, onFinished);

  if (title === undefined)
    return <NoticeDialog title="테스트할 자료를 찾을 수 없어요" buttons={[{ text: "테스트 나가기", onPress: onExit }]} />;
  if (!canBuildListQuiz(own, cardListItems) || !live.length)
    return (
      <NoticeDialog
        title="테스트할 카드가 부족해요"
        message="뒷면에 항목을 한 줄씩 적은 카드가 여러 장 있어야 테스트를 만들 수 있어요."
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
              {wrong.length ? `${total}문제 중 ${correctCount}문제의 항목을 모두 골랐어요.` : "모든 문제의 항목을 빠짐없이 골랐어요."}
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
                const mine = new Set(answers[q.cardId]);
                const hits = q.choices.filter((c, at) => c.correct && mine.has(at)).length;
                return (
                  <View key={q.cardId} style={[styles.reviewRow, i > 0 && styles.reviewDivider]}>
                    <View style={[s.row, { flexWrap: "nowrap", alignItems: "baseline", gap: 8 }]}>
                      <Text style={[s.text, { flexShrink: 1, fontWeight: "600" }]}>
                        {plainText(card.termRichText) || "이미지 카드"}
                      </Text>
                      <Text style={[s.muted, { fontSize: 12, flexShrink: 0 }]}>{listAnswerCount(q)}개 중 {hits}개 맞힘</Text>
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
  const mine = new Set(submitted ?? picked);
  const right = submitted ? isListAnswerCorrect(question!, submitted) : false;
  const full = picked.length >= need;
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
            <View style={[styles.trackFill, { width: `${((index + (submitted ? 1 : 0)) / live.length) * 100}%` }]} />
          </View>
          <Text accessibilityLiveRegion="polite" numberOfLines={1} style={styles.badge}>
            문제 {index + 1}/{live.length}
          </Text>
        </View>
        <View style={[s.row, styles.meta]}>
          <Text numberOfLines={1} style={[s.label, { flex: 1 }]}>
            {title} · 항목 모두 고르기 · {round}회차
          </Text>
          <Text numberOfLines={1} style={[s.label, { color: colors.success, flexShrink: 0 }]}>정답 {correctCount}개</Text>
        </View>
        <View style={styles.page}>
          <View accessibilityLabel={`문제, 항목 ${need}개`} style={styles.question}>
            <View style={[s.row, { flexWrap: "nowrap", justifyContent: "space-between" }]}>
              <Text style={styles.questionTag}>앞면</Text>
              <Text style={styles.count}>({need})</Text>
            </View>
            {card.frontImageUrl ? <Attachment url={card.frontImageUrl} /> : null}
            <CardPreview html={card.termRichText} />
          </View>
          <Text accessibilityLiveRegion="polite" style={[s.caption, { textAlign: "center" }]}>
            {submitted
              ? right
                ? "정답이에요! 모든 항목을 골랐어요."
                : "아쉬워요. 초록색이 정답 항목이에요."
              : full
                ? `${need}개를 모두 골랐어요. 확인을 눌러 주세요.`
                : `이 카드에 속한 항목 ${need}개를 골라 주세요 (${picked.length}/${need})`}
          </Text>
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
        {submitted ? (
          <Button title={isLast ? "결과 보기" : "다음 문제"} icon="arrow" iconPosition="end" onPress={next} />
        ) : (
          <Button title={`확인 (${picked.length}/${need})`} icon="check" disabled={!full} onPress={submit} />
        )}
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
  dock: { width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 20, paddingTop: 8, paddingBottom: 14 },
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: radius.card, padding: 14, gap: 2 },
  reviewList: { backgroundColor: colors.card, borderRadius: radius.card, overflow: "hidden" },
  reviewRow: { gap: 6, paddingHorizontal: 16, paddingVertical: 12 },
  reviewDivider: { borderTopWidth: 1, borderColor: colors.border },
});
