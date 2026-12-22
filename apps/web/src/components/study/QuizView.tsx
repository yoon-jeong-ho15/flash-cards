import React, { useEffect } from 'react';
import { ArrowRight, Check, Layers, X } from 'lucide-react';
import { useQuizSource } from '../../hooks/useQuizSource';
import { useQuizSession } from '../../hooks/useQuizSession';
import { RichTextViewer } from '../editor/RichTextViewer';
import { ImageWithSkeleton } from '../common/ImageWithSkeleton';
import { EmptyState } from '../common/EmptyState';
import { Button } from '@/components/ui/button';
import { DontKnowButton } from './DontKnowButton';
import { PreviousQuestionButton } from './PreviousQuestionButton';
import { QuizCardEdit } from './QuizCardEdit';
import { QuizHeader } from './QuizHeader';
import { QuizResult } from './QuizResult';
import { choiceQuiz, plainText } from '@flashcards/shared';
import type { TodaySource } from '@flashcards/types';
import { cn } from '@/lib/utils';

interface QuizViewProps {
  setId?: string;
  /** A whole folder; replaces setId. */
  folderId?: string;
  /** Today's bundle; replaces setId. */
  today?: TodaySource;
  onExit: () => void;
  /** Called once when the result screen first shows. */
  onFinished?: () => void;
}

/** Multiple-choice test: the card's back is the question, and its front is picked among four. */
export const QuizView: React.FC<QuizViewProps> = ({ setId, folderId, today, onExit, onFinished }) => {
  const { title, cards, onlyIds, backLabel } = useQuizSource(setId, today, folderId);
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
  } = useQuizSession(choiceQuiz, { cards, onlyIds, onFinished });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onExit();
        return;
      }
      if (!question) return;
      const number = Number(event.key);
      if (Number.isInteger(number) && number >= 1 && number <= question.choiceIds.length) {
        event.preventDefault();
        submit(question.choiceIds[number - 1]);
      } else if (event.key === '0') {
        event.preventDefault();
        submit(choiceQuiz.dontKnow);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        previous();
      } else if (event.key === 'Enter' && (event.target as Element).closest?.('[data-previous-question]')) {
        // Enter on "이전 문제" presses that button instead of moving on.
        return;
      } else if ((event.key === 'Enter' || event.key === 'ArrowRight') && chosen) {
        // Enter on a focused choice must not also re-trigger it.
        event.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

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
          description="앞면이 서로 다른 카드가 2장 이상 있어야 테스트를 만들 수 있어요."
          action={<Button onClick={onExit}>{backLabel}</Button>}
        />
      </div>
    );

  if (finished)
    return (
      <QuizResult
        title={title}
        round={round}
        total={questions.length}
        correctCount={correctCount}
        wrongCount={wrong.length}
        summary={wrong.length ? `${questions.length}문제 중 ${correctCount}문제를 맞혔어요.` : '모든 문제의 정답을 골랐어요.'}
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
            <li key={q.cardId} className={cn('flex flex-col gap-1 px-4 py-3', i > 0 && 'border-t border-border')}>
              <p className="line-clamp-2 text-[13px] leading-5 text-muted-foreground">
                {plainText(card.definitionRichText) || '내용 없음'}
              </p>
              <p className="flex items-start gap-1.5 text-[15px] font-semibold leading-[22px] text-success">
                <Check className="mt-[3px] h-4 w-4 shrink-0" strokeWidth={3} />
                <span className="min-w-0 break-words">{plainText(card.termRichText) || '이미지 카드'}</span>
              </p>
              {(picked || gaveUp) && (
                <p className="flex items-start gap-1.5 text-[13px] leading-5 text-destructive">
                  <X className="mt-[2px] h-4 w-4 shrink-0" strokeWidth={3} />
                  <span className="min-w-0 break-words">
                    내 답: {picked ? plainText(picked.termRichText) || '이미지 카드' : '모르겠어요'}
                  </span>
                </p>
              )}
            </li>
          );
        })}
      </QuizResult>
    );

  const card = byId.get(question!.cardId)!;
  const backImage = card.backImageUrl || card.imageUrl;
  const isLast = index === questions.length - 1;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[760px] flex-col">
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
      <div className="flex flex-1 flex-col gap-4 px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-5">
        <section
          aria-label="문제"
          className="flex max-h-[40vh] min-h-[140px] flex-col rounded-sheet border border-[color:var(--surface-border)] bg-card p-[22px] shadow-[0_2px_4px_rgb(23_23_28/0.04),0_16px_40px_rgb(23_23_28/0.06)] dark:shadow-none"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-[9px] bg-success-soft px-[13px] py-1.5 text-[11px] font-bold text-success">뜻</span>
            {chosen && <QuizCardEdit key={card.id} card={card} />}
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-1 pt-3">
            <div className="my-auto w-full">
              {backImage && (
                <ImageWithSkeleton
                  src={backImage}
                  alt="카드 설명 이미지"
                  containerClassName="mx-auto mb-3 flex max-h-[160px] min-h-[80px] w-full items-center justify-center overflow-hidden rounded-control bg-muted"
                  className="mx-auto max-h-[160px] object-contain"
                />
              )}
              <RichTextViewer html={card.definitionRichText} textSize="lg" className="text-center leading-relaxed" />
            </div>
          </div>
        </section>
        <p className="text-caption text-center">
          {!chosen
            ? '알맞은 앞면을 골라 주세요'
            : chosen === card.id
              ? '정답이에요!'
              : chosen === choiceQuiz.dontKnow
                ? '괜찮아요. 정답을 확인해 보세요.'
                : '아쉬워요. 정답을 확인해 보세요.'}
        </p>
        <div role="radiogroup" aria-label="보기" className="grid gap-2.5 sm:grid-cols-2">
          {question!.choiceIds.map((choiceId, i) => {
            const choice = byId.get(choiceId)!;
            const isAnswer = choiceId === card.id;
            const state = !chosen ? 'idle' : isAnswer ? 'correct' : choiceId === chosen ? 'wrong' : 'dim';
            return (
              <button
                key={choiceId}
                type="button"
                role="radio"
                aria-checked={chosen === choiceId}
                aria-disabled={Boolean(chosen)}
                onClick={() => submit(choiceId)}
                className={cn(
                  'flex min-h-[64px] items-center gap-3 rounded-card border-2 bg-card px-4 py-3 text-left transition-[border-color,background-color,opacity] duration-150',
                  state === 'idle' && 'border-transparent hover:border-primary/40 active:scale-[0.99]',
                  state === 'correct' && 'border-success bg-success-soft',
                  state === 'wrong' && 'border-destructive bg-destructive-soft',
                  state === 'dim' && 'border-transparent opacity-50',
                  chosen && 'cursor-default'
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums',
                    state === 'correct' ? 'bg-success text-success-foreground' : state === 'wrong' ? 'bg-destructive text-white' : 'bg-muted text-muted-foreground'
                  )}
                >
                  {state === 'correct' ? <Check className="h-4 w-4" strokeWidth={3} /> : state === 'wrong' ? <X className="h-4 w-4" strokeWidth={3} /> : i + 1}
                </span>
                {/* Images inside a choice select it rather than opening the original. */}
                <span className="pointer-events-none flex min-w-0 flex-1 items-center gap-3 [&_*]:pointer-events-none">
                  {choice.frontImageUrl && (
                    <ImageWithSkeleton
                      src={choice.frontImageUrl}
                      alt=""
                      containerClassName="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-muted"
                      className="h-12 w-12 object-cover"
                    />
                  )}
                  <span className="min-w-0 flex-1 [&_.rich-content]:max-h-28 [&_.rich-content]:overflow-hidden [&_img]:max-h-20">
                    <RichTextViewer html={choice.termRichText} textSize="base" className="font-semibold" />
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-auto flex gap-2.5 pt-2">
          <PreviousQuestionButton disabled={index === 0} onClick={previous} />
          <DontKnowButton answered={Boolean(chosen)} onClick={() => submit(choiceQuiz.dontKnow)} />
          <Button
            onClick={next}
            disabled={!chosen}
            className="min-w-0 flex-[3]"
            rightIcon={<ArrowRight className="h-[18px] w-[18px]" />}
          >
            {isLast ? '결과 보기' : '다음 문제'}
          </Button>
        </div>
      </div>
    </div>
  );
};
