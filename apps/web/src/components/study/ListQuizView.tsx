import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Layers, X } from 'lucide-react';
import { isListAnswerCorrect, listAnswerCount, type TodaySource } from '@flashcards/types';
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
import { isListQuestionOutdated, listQuiz, plainText } from '@flashcards/shared';
import { cn } from '@/lib/utils';

interface ListQuizViewProps {
  setId?: string;
  /** A whole folder; replaces setId. */
  folderId?: string;
  /** Today's bundle; replaces setId. */
  today?: TodaySource;
  onExit: () => void;
  /** Called once when the result screen first shows. */
  onFinished?: () => void;
}

/** "Pick every item" test: the card's front and how many items its back lists; pick them all among about fifteen. */
export const ListQuizView: React.FC<ListQuizViewProps> = ({ setId, folderId, today, onExit, onFinished }) => {
  const { title, cards, onlyIds, backLabel } = useQuizSource(setId, today, folderId);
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
  } = useQuizSession(listQuiz, { cards, onlyIds, onFinished });
  // Picks not submitted yet; looking back at earlier questions keeps them.
  const [picked, setPicked] = useState<number[]>([]);
  const need = question ? listAnswerCount(question) : 0;

  const again = (start: () => void) => {
    setPicked([]);
    start();
  };
  const toggle = (choice: number) => {
    if (!question || submitted) return;
    setPicked((previous) =>
      previous.includes(choice) ? previous.filter((i) => i !== choice) : previous.length < need ? [...previous, choice] : previous
    );
  };
  const submit = () => {
    if (!question || submitted || picked.length !== need) return;
    submitAnswer(picked);
    setPicked([]);
  };
  const giveUp = () => {
    if (submitted) return;
    submitAnswer(listQuiz.dontKnow);
    setPicked([]);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onExit();
      } else if (event.key === '0') {
        event.preventDefault();
        giveUp();
      } else if (event.key === 'ArrowLeft' && question) {
        event.preventDefault();
        previous();
      } else if (event.key === 'Enter' && (event.target as Element).closest?.('[data-previous-question]')) {
        // Enter on "이전 문제" presses that button instead of submitting or moving on.
        return;
      } else if (event.key === 'Enter' && !submitted && (event.target as Element).closest?.('[data-dont-know]')) {
        // Enter on "모르겠어요" presses that button instead of submitting the picks.
        return;
      } else if (event.key === 'Enter' || (event.key === 'ArrowRight' && submitted)) {
        // Enter on a focused choice must not also toggle it.
        event.preventDefault();
        if (submitted) next();
        else submit();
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
          description="뒷면에 항목을 한 줄씩 적은 카드가 여러 장 있어야 테스트를 만들 수 있어요."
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
        summary={wrong.length ? `${questions.length}문제 중 ${correctCount}문제의 항목을 모두 골랐어요.` : '모든 문제의 항목을 빠짐없이 골랐어요.'}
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
            <li key={q.cardId} className={cn('flex flex-col gap-1.5 px-4 py-3', i > 0 && 'border-t border-border')}>
              <p className="flex items-baseline gap-2">
                <span className="min-w-0 break-words text-[15px] font-semibold leading-[22px]">
                  {plainText(card.termRichText) || '이미지 카드'}
                </span>
                <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
                  {mine.size ? `${listAnswerCount(q)}개 중 ${hits}개 맞힘` : '모르겠어요'}
                </span>
              </p>
              <ul className="flex flex-col gap-1">
                {q.choices.map((choice, at) =>
                  choice.correct ? (
                    <li
                      key={at}
                      className={cn('flex items-start gap-1.5 text-[13px] leading-5', mine.has(at) ? 'text-success' : 'text-warm')}
                    >
                      <Check className="mt-[2px] h-4 w-4 shrink-0" strokeWidth={3} />
                      <span className="min-w-0 break-words">
                        {choice.text}
                        {!mine.has(at) && <span className="ml-1.5 text-xs font-semibold">놓침</span>}
                      </span>
                    </li>
                  ) : mine.has(at) ? (
                    <li key={at} className="flex items-start gap-1.5 text-[13px] leading-5 text-destructive">
                      <X className="mt-[2px] h-4 w-4 shrink-0" strokeWidth={3} />
                      <span className="min-w-0 break-words">내 답: {choice.text}</span>
                    </li>
                  ) : null
                )}
              </ul>
            </li>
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
    <div className="mx-auto flex min-h-dvh w-full max-w-[760px] flex-col">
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
      <div className="flex flex-1 flex-col gap-4 px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-5">
        <section
          aria-label="문제"
          className="flex max-h-[32vh] min-h-[120px] flex-col rounded-sheet border border-[color:var(--surface-border)] bg-card p-[22px] shadow-[0_2px_4px_rgb(23_23_28/0.04),0_16px_40px_rgb(23_23_28/0.06)] dark:shadow-none"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-[9px] bg-accent px-[13px] py-1.5 text-[11px] font-bold text-primary">앞면</span>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-foreground px-3 py-1 text-[13px] font-bold tabular-nums text-background">
                ({need})
              </span>
              {submitted && <QuizCardEdit key={card.id} card={card} />}
            </div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-1 pt-3">
            <div className="my-auto w-full">
              {card.frontImageUrl && (
                <ImageWithSkeleton
                  src={card.frontImageUrl}
                  alt="카드 앞면 이미지"
                  containerClassName="mx-auto mb-3 flex max-h-[140px] min-h-[80px] w-full items-center justify-center overflow-hidden rounded-control bg-muted"
                  className="mx-auto max-h-[140px] object-contain"
                />
              )}
              <RichTextViewer html={card.termRichText} textSize="lg" className="text-center font-semibold leading-relaxed" />
            </div>
          </div>
        </section>
        <p aria-live="polite" className="text-caption text-center">
          {submitted
            ? right
              ? '정답이에요! 모든 항목을 골랐어요.'
              : submitted.length
                ? '아쉬워요. 초록색이 정답 항목이에요.'
                : '괜찮아요. 초록색이 정답 항목이에요.'
            : full
              ? `${need}개를 모두 골랐어요. 확인을 눌러 주세요.`
              : `이 카드에 속한 항목 ${need}개를 골라 주세요 (${picked.length}/${need})`}
        </p>
        {submitted && isListQuestionOutdated(question!, card) && (
          <p role="status" className="text-caption text-center">
            카드를 수정했어요. 보기에는 다음 테스트부터 반영돼요.
          </p>
        )}
        <div role="group" aria-label="보기" className="grid gap-2 sm:grid-cols-2">
          {question!.choices.map((choice, at) => {
            const selected = mine.has(at);
            const state = !submitted
              ? selected
                ? 'selected'
                : 'idle'
              : choice.correct
                ? selected
                  ? 'correct'
                  : 'missed'
                : selected
                  ? 'wrong'
                  : 'dim';
            return (
              <button
                key={at}
                type="button"
                role="checkbox"
                aria-checked={selected}
                aria-disabled={Boolean(submitted) || (!selected && full)}
                onClick={() => toggle(at)}
                className={cn(
                  'flex min-h-[52px] items-center gap-3 rounded-card border-2 bg-card px-3.5 py-2.5 text-left transition-[border-color,background-color,opacity] duration-150',
                  state === 'idle' && (full ? 'border-transparent opacity-60' : 'border-transparent hover:border-primary/40 active:scale-[0.99]'),
                  state === 'selected' && 'border-primary bg-primary/10',
                  state === 'correct' && 'border-success bg-success-soft',
                  state === 'missed' && 'border-dashed border-success',
                  state === 'wrong' && 'border-destructive bg-destructive-soft',
                  state === 'dim' && 'border-transparent opacity-45',
                  submitted && 'cursor-default'
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2',
                    state === 'selected' && 'border-primary bg-primary text-primary-foreground',
                    state === 'correct' && 'border-success bg-success text-success-foreground',
                    state === 'missed' && 'border-success text-success',
                    state === 'wrong' && 'border-destructive bg-destructive text-white',
                    (state === 'idle' || state === 'dim') && 'border-border'
                  )}
                >
                  {(state === 'selected' || state === 'correct' || state === 'missed') && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                  {state === 'wrong' && <X className="h-3.5 w-3.5" strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1 break-words text-[15px] leading-[22px]">{choice.text}</span>
                {state === 'missed' && <span className="shrink-0 text-xs font-semibold text-success">놓침</span>}
              </button>
            );
          })}
        </div>
        <div className="sticky bottom-0 mt-auto flex gap-2.5 bg-study pb-1 pt-2">
          <PreviousQuestionButton disabled={index === 0} onClick={previous} />
          <DontKnowButton answered={Boolean(submitted)} onClick={giveUp} />
          {submitted ? (
            <Button onClick={next} className="min-w-0 flex-[3]" rightIcon={<ArrowRight className="h-[18px] w-[18px]" />}>
              {isLast ? '결과 보기' : '다음 문제'}
            </Button>
          ) : (
            <Button onClick={submit} disabled={!full} className="min-w-0 flex-[3]" leftIcon={<Check className="h-[18px] w-[18px]" />}>
              확인 ({picked.length}/{need})
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
