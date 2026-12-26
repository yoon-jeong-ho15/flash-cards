import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import type { Card } from "../core/types";
import { Button, NoticeDialog } from "./kit";
import { PreviousQuestionButton } from "./PreviousQuestionButton";
import { QuizHeader } from "./QuizHeader";
import { QuizLoading } from "./QuizLoading";
import { QuizResult } from "./QuizResult";
import { useThemedStyles, type Palette } from "./theme";
import type { QuizVisit } from "./useQuizSession";
import type { QuizSource } from "./useQuizSource";

interface QuizScreenProps<Q extends { cardId: string }, A> {
  source: QuizSource;
  quiz: QuizVisit<Q, A>;
  /** What this quiz asks for, as shown next to the title. */
  mode: string;
  /** Which cards this quiz needs, shown when there are too few. */
  requirement: string;
  /** The result's line under the headline. */
  summary: string;
  onDontKnow: () => void;
  onExit: () => void;
  /** Called before a retry or a restart. */
  onNewRound?: () => void;
  /** Takes the place of the next button until the question is answered. */
  submitButton?: React.ReactNode;
  renderQuestion: (question: Q, card: Card) => React.ReactNode;
  /** A wrong card's row on the result; without the question when it was answered on an earlier visit. */
  renderWrong: (card: Card, question?: Q) => React.ReactNode;
}

/** What every quiz screen shares: the notices, the loading screen, the result, and the frame around a question. */
export function QuizScreen<Q extends { cardId: string }, A>({
  source: { title, backLabel },
  quiz,
  mode,
  requirement,
  summary,
  onDontKnow,
  onExit,
  onNewRound,
  submitButton,
  renderQuestion,
  renderWrong,
}: QuizScreenProps<Q, A>) {
  const styles = useThemedStyles(createStyles);
  const { byId, questions, index, round, question, outcome } = quiz;
  const answered = quiz.answer !== undefined;

  if (title === undefined)
    return <NoticeDialog title="테스트할 자료를 찾을 수 없어요" buttons={[{ text: "테스트 나가기", onPress: onExit }]} />;
  if (quiz.preparing) return <QuizLoading progress={quiz.preparing} onExit={onExit} />;
  if (!questions.length)
    return (
      <NoticeDialog
        title="테스트할 카드가 부족해요"
        message={requirement}
        buttons={[{ text: backLabel, onPress: onExit }]}
      />
    );
  if (!question) {
    const { total, correctCount, wrong, unknownCount } = outcome;
    const startRound = (start: () => void) => () => {
      onNewRound?.();
      start();
    };
    return (
      <QuizResult
        title={title}
        round={round}
        total={total}
        correctCount={correctCount}
        wrongCount={wrong.length}
        summary={unknownCount ? `${summary} 앞서 푼 ${unknownCount}문제는 맞았는지 기록이 없어 뺐어요.` : summary}
        backLabel={backLabel}
        onPrevious={quiz.previous}
        onRetryWrong={startRound(quiz.retryWrong)}
        onRestartAll={startRound(quiz.restartAll)}
        onExit={onExit}
      >
        {wrong.map(({ cardId, question }, i) => (
          <View key={cardId} style={[styles.reviewRow, i > 0 && styles.reviewDivider]}>
            {renderWrong(byId.get(cardId)!, question)}
          </View>
        ))}
      </QuizResult>
    );
  }

  return (
    <>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <QuizHeader
          title={title}
          mode={mode}
          round={round}
          progress={quiz.header}
          answered={answered}
          onExit={onExit}
        />
        <View style={styles.page}>{renderQuestion(question, byId.get(question.cardId)!)}</View>
      </ScrollView>
      <View style={styles.dock}>
        <PreviousQuestionButton disabled={index === 0} onPress={quiz.previous} />
        <View style={styles.dockSide}>
          <Button title="모르겠어요" tone="secondary" disabled={answered} onPress={onDontKnow} />
        </View>
        <View style={styles.dockMain}>
          {!answered && submitButton ? (
            submitButton
          ) : (
            <Button
              title={index === questions.length - 1 ? "결과 보기" : "다음 문제"}
              icon="arrow"
              iconPosition="end"
              disabled={!answered}
              onPress={quiz.next}
            />
          )}
        </View>
      </View>
    </>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  page: { width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16, gap: 14 },
  dock: { flexDirection: "row", gap: 10, width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 20, paddingTop: 8, paddingBottom: 14 },
  // "모르겠어요" keeps its place after answering, so a double tap never lands on the other button.
  dockSide: { flex: 2 },
  dockMain: { flex: 3 },
  reviewRow: { paddingHorizontal: 16, paddingVertical: 12 },
  reviewDivider: { borderTopWidth: 1, borderColor: colors.border },
});
