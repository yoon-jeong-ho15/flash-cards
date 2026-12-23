import React from 'react';
import { ArrowRight, Layers } from 'lucide-react';
import type { Card } from '../../types';
import type { QuizSource } from '../../hooks/useQuizSource';
import type { QuizVisit } from '../../hooks/useQuizSession';
import { EmptyState } from '../common/EmptyState';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { DontKnowButton } from './DontKnowButton';
import { PreviousQuestionButton } from './PreviousQuestionButton';
import { QuizHeader } from './QuizHeader';
import { QuizResult } from './QuizResult';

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
  /** Keeps the buttons in view while a long list of choices scrolls. */
  stickyActions?: boolean;
  renderQuestion: (question: Q, card: Card) => React.ReactNode;
  /** A wrong question's row on the result. */
  renderWrong: (question: Q, card: Card) => React.ReactNode;
}

/** What every quiz screen shares: the missing and too-few-cards notices, the result, and the frame around a question. */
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
  stickyActions,
  renderQuestion,
  renderWrong,
}: QuizScreenProps<Q, A>) {
  const { byId, questions, index, round, question, correctCount, wrong } = quiz;
  const answered = quiz.answer !== undefined;

  if (title === undefined)
    return (
      <div className="page-container">
        <EmptyState title="테스트할 자료를 찾을 수 없어요" action={<Button onClick={onExit}>돌아가기</Button>} />
      </div>
    );
  if (!questions.length)
    return (
      <div className="mx-auto max-w-lg px-5 py-16">
        <EmptyState
          icon={<Layers className="h-8 w-8 text-primary" />}
          title="테스트할 카드가 부족해요"
          description={requirement}
          action={<Button onClick={onExit}>{backLabel}</Button>}
        />
      </div>
    );
  if (!question) {
    const startRound = (start: () => void) => () => {
      onNewRound?.();
      start();
    };
    return (
      <QuizResult
        title={title}
        round={round}
        total={questions.length}
        correctCount={correctCount}
        wrongCount={wrong.length}
        summary={summary}
        backLabel={backLabel}
        onPrevious={quiz.previous}
        onRetryWrong={startRound(quiz.retryWrong)}
        onRestartAll={startRound(quiz.restartAll)}
        onExit={onExit}
      >
        {wrong.map((q, i) => (
          <li key={q.cardId} className={cn('px-4 py-3', i > 0 && 'border-t border-border')}>
            {renderWrong(q, byId.get(q.cardId)!)}
          </li>
        ))}
      </QuizResult>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[760px] flex-col">
      <QuizHeader
        title={title}
        mode={mode}
        round={round}
        index={index}
        total={questions.length}
        answered={answered}
        correctCount={correctCount}
        onExit={onExit}
      />
      <div className="flex flex-1 flex-col gap-4 px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-5">
        {renderQuestion(question, byId.get(question.cardId)!)}
        <div className={cn('mt-auto flex gap-2.5 pt-2', stickyActions && 'sticky bottom-0 bg-study pb-1')}>
          <PreviousQuestionButton disabled={index === 0} onClick={quiz.previous} />
          <DontKnowButton answered={answered} onClick={onDontKnow} />
          {!answered && submitButton ? (
            submitButton
          ) : (
            <Button
              onClick={quiz.next}
              disabled={!answered}
              className="min-w-0 flex-[3]"
              rightIcon={<ArrowRight className="h-[18px] w-[18px]" />}
            >
              {index === questions.length - 1 ? '결과 보기' : '다음 문제'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
