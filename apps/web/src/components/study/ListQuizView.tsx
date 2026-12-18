import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Layers, RotateCcw, X } from 'lucide-react';
import {
  buildListQuiz,
  canBuildListQuiz,
  claimFirstAnswer,
  isListAnswerCorrect,
  listAnswerCount,
  listQuizAnswer,
  reconcileListQuiz,
  type ListQuizQuestion,
} from '../../types';
import { useFinishedOnce, useQuizSource, type TodaySource } from '../../hooks/useQuizSource';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { RichTextViewer } from '../editor/RichTextViewer';
import { ImageWithSkeleton } from '../common/ImageWithSkeleton';
import { EmptyState } from '../common/EmptyState';
import { Button } from '@/components/ui/button';
import { ResultRing } from './StudyComplete';
import { cardListItems, quizFrontKey } from '../../utils/search';
import { plainText } from '@flashcards/shared';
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

const source = { items: cardListItems, frontKey: quizFrontKey };

/** "Pick every item" test: the card's front and how many items its back lists; pick them all among about fifteen. */
export const ListQuizView: React.FC<ListQuizViewProps> = ({ setId, folderId, today, onExit, onFinished }) => {
  const { title, cards, onlyIds: askIds, backLabel } = useQuizSource(setId, today, folderId);
  const [questions, setQuestions] = useState<ListQuizQuestion[]>(() => buildListQuiz(cards, source, { onlyIds: askIds }));
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  // Submitted picks per card; a question is answered once it has an entry here.
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [round, setRound] = useState(1);
  const recordReview = useFlashcardStore((state) => state.recordReview);
  // Cards already scored while this screen is open, across retry rounds and restarts.
  const scored = useRef(new Set<string>());

  const byId = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);
  // Cards deleted elsewhere (another tab or device) drop out instead of leaving a broken question.
  const live = useMemo(() => reconcileListQuiz(questions, new Set(byId.keys())), [questions, byId]);
  const finished = index >= live.length;
  const question = finished ? undefined : live[index];
  const need = question ? listAnswerCount(question) : 0;
  const submitted = question ? answers[question.cardId] : undefined;
  const isRight = (q: ListQuizQuestion) => answers[q.cardId] !== undefined && isListAnswerCorrect(q, answers[q.cardId]);
  const correctCount = live.filter(isRight).length;
  const wrong = live.filter((q) => answers[q.cardId] !== undefined && !isRight(q));

  const restart = (onlyIds?: string[]) => {
    setQuestions(buildListQuiz(cards, source, { onlyIds: onlyIds ?? askIds }));
    setAnswers({});
    setPicked([]);
    setIndex(0);
    setRound((value) => (onlyIds ? value + 1 : 1));
  };
  const toggle = (choice: number) => {
    if (!question || submitted) return;
    setPicked((previous) =>
      previous.includes(choice) ? previous.filter((i) => i !== choice) : previous.length < need ? [...previous, choice] : previous
    );
  };
  const submit = () => {
    if (!question || submitted || picked.length !== need) return;
    setAnswers((previous) => ({ ...previous, [question.cardId]: picked }));
    // Only a card's first answer on this screen counts toward the card's memory.
    if (claimFirstAnswer(scored.current, question.cardId)) {
      void recordReview(question.cardId, listQuizAnswer(question, picked)).catch((error) =>
        console.error('Failed to record card review', error)
      );
    }
  };
  const next = () => {
    if (!submitted) return;
    setPicked([]);
    setIndex((value) => value + 1);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onExit();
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

  useFinishedOnce(finished && live.length > 0, onFinished);

  if (title === undefined)
    return (
      <div className="page-container">
        <EmptyState title="테스트할 자료를 찾을 수 없어요" action={<Button onClick={onExit}>돌아가기</Button>} />
      </div>
    );
  if (!canBuildListQuiz(cards, cardListItems) || !live.length)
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

  if (finished) {
    const total = live.length;
    const percent = total ? Math.round((correctCount / total) * 100) : 0;
    return (
      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-6 px-5 pb-10 pt-10 sm:pt-16">
        <div className="flex flex-col items-center gap-[18px]">
          <ResultRing percent={percent} label={`${correctCount}/${total}`} caption="정답" />
          <div className="flex flex-col items-center gap-1.5 text-center">
            <p className="text-label">
              {title} · 테스트 {round}회차
            </p>
            <h1 className="page-title">{wrong.length ? '테스트를 마쳤어요' : '모두 맞혔어요!'}</h1>
            <p className="text-[13px] leading-5 text-muted-foreground">
              {wrong.length ? `${total}문제 중 ${correctCount}문제의 항목을 모두 골랐어요.` : '모든 문제의 항목을 빠짐없이 골랐어요.'}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-0.5 rounded-card bg-card p-3.5">
            <span className="text-[13px] leading-5 text-muted-foreground">맞힌 문제</span>
            <span className="text-xl font-bold tabular-nums text-success">{correctCount}개</span>
          </div>
          <div className="flex flex-col gap-0.5 rounded-card bg-card p-3.5">
            <span className="text-[13px] leading-5 text-muted-foreground">틀린 문제</span>
            <span className="text-xl font-bold tabular-nums text-warm">{wrong.length}개</span>
          </div>
        </div>
        {wrong.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <h2 className="text-h2">틀린 문제</h2>
            <ul className="overflow-hidden rounded-card bg-card">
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
                        {listAnswerCount(q)}개 중 {hits}개 맞힘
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
            </ul>
          </section>
        )}
        <div className="flex flex-col gap-2.5">
          <Button
            onClick={() => restart(wrong.map((q) => q.cardId))}
            disabled={!wrong.length}
            leftIcon={<RotateCcw className="h-[18px] w-[18px]" />}
          >
            틀린 문제 다시 풀기
          </Button>
          <Button variant="secondary" className="bg-card hover:bg-accent" onClick={() => restart()}>
            전체 다시 풀기
          </Button>
          <Button variant="secondary" className="bg-card hover:bg-accent" onClick={onExit}>
            {backLabel}
          </Button>
        </div>
      </div>
    );
  }

  const card = byId.get(question!.cardId)!;
  const isLast = index === live.length - 1;
  const position = ((index + (submitted ? 1 : 0)) / live.length) * 100;
  const mine = new Set(submitted ?? picked);
  const right = submitted ? isListAnswerCorrect(question!, submitted) : false;
  const full = picked.length >= need;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[760px] flex-col">
      <header className="flex items-center gap-3 px-3 py-2">
        <button
          type="button"
          onClick={onExit}
          title="테스트 나가기 (Esc)"
          aria-label="테스트 나가기"
          className="flex h-11 w-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-card"
        >
          <X className="h-[22px] w-[22px]" />
        </button>
        <div
          role="progressbar"
          aria-label="테스트 진행"
          aria-valuemin={0}
          aria-valuemax={live.length}
          aria-valuenow={index + 1}
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-track"
        >
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${position}%` }} />
        </div>
        <span aria-live="polite" className="shrink-0 rounded-[10px] bg-accent px-2.5 py-[7px] text-[11px] font-bold tabular-nums text-primary">
          문제 {index + 1}/{live.length}
        </span>
      </header>
      <div className="flex items-center gap-2 px-5">
        <h1 className="text-label min-w-0 flex-1 truncate">
          {title} · 항목 모두 고르기 · {round}회차
        </h1>
        <span className="text-label text-success">정답 {correctCount}개</span>
      </div>
      <div className="flex flex-1 flex-col gap-4 px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-5">
        <section
          aria-label="문제"
          className="flex max-h-[32vh] min-h-[120px] flex-col rounded-sheet border border-[color:var(--surface-border)] bg-card p-[22px] shadow-[0_2px_4px_rgb(23_23_28/0.04),0_16px_40px_rgb(23_23_28/0.06)] dark:shadow-none"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-[9px] bg-accent px-[13px] py-1.5 text-[11px] font-bold text-primary">앞면</span>
            <span className="rounded-full bg-foreground px-3 py-1 text-[13px] font-bold tabular-nums text-background">
              ({need})
            </span>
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
              : '아쉬워요. 초록색이 정답 항목이에요.'
            : full
              ? `${need}개를 모두 골랐어요. 확인을 눌러 주세요.`
              : `이 카드에 속한 항목 ${need}개를 골라 주세요 (${picked.length}/${need})`}
        </p>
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
        <div className="sticky bottom-0 mt-auto bg-study pb-1 pt-2">
          {submitted ? (
            <Button onClick={next} className="w-full" rightIcon={<ArrowRight className="h-[18px] w-[18px]" />}>
              {isLast ? '결과 보기' : '다음 문제'}
            </Button>
          ) : (
            <Button onClick={submit} disabled={!full} className="w-full" leftIcon={<Check className="h-[18px] w-[18px]" />}>
              확인 ({picked.length}/{need})
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
