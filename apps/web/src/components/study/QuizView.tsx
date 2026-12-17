import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Layers, RotateCcw, X } from 'lucide-react';
import { buildQuiz, canBuildQuiz, claimFirstAnswer, reconcileQuiz, type QuizQuestion } from '../../types';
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

interface QuizViewProps {
  setId?: string;
  /** Today's bundle; replaces setId. */
  today?: TodaySource;
  onExit: () => void;
  /** Called once when the result screen first shows. */
  onFinished?: () => void;
}

/** Multiple-choice test: the card's back is the question, and its front is picked among four. */
export const QuizView: React.FC<QuizViewProps> = ({ setId, today, onExit, onFinished }) => {
  const { title, cards, onlyIds: askIds, backLabel } = useQuizSource(setId, today);
  const [questions, setQuestions] = useState<QuizQuestion[]>(() => buildQuiz(cards, quizFrontKey, { onlyIds: askIds }));
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [round, setRound] = useState(1);
  const recordFamiliarity = useFlashcardStore((state) => state.recordFamiliarity);
  // Cards already scored while this screen is open, across retry rounds and restarts.
  const scored = useRef(new Set<string>());

  const byId = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);
  // Cards deleted elsewhere (another tab or device) drop out instead of leaving a broken question.
  const live = useMemo(() => reconcileQuiz(questions, new Set(byId.keys())), [questions, byId]);
  const finished = index >= live.length;
  const question = finished ? undefined : live[index];
  const chosen = question ? answers[question.cardId] : undefined;
  const correctCount = live.filter((q) => answers[q.cardId] === q.cardId).length;
  const wrong = live.filter((q) => answers[q.cardId] !== undefined && answers[q.cardId] !== q.cardId);

  const restart = (onlyIds?: string[]) => {
    setQuestions(buildQuiz(cards, quizFrontKey, { onlyIds: onlyIds ?? askIds }));
    setAnswers({});
    setIndex(0);
    setRound((value) => (onlyIds ? value + 1 : 1));
  };
  const choose = (choiceId: string) => {
    if (!question || chosen) return;
    setAnswers((previous) => ({ ...previous, [question.cardId]: choiceId }));
    // Only a card's first answer on this screen counts toward familiarity.
    if (claimFirstAnswer(scored.current, question.cardId)) {
      const card = byId.get(question.cardId);
      void recordFamiliarity(question.cardId, { kind: 'choice', correct: choiceId === question.cardId }, !!card && cardListItems(card).length > 0).catch(
        (error) => console.error('Failed to record card familiarity', error)
      );
    }
  };
  const next = () => {
    if (chosen) setIndex((value) => value + 1);
  };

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
        choose(question.choiceIds[number - 1]);
      } else if ((event.key === 'Enter' || event.key === 'ArrowRight') && chosen) {
        // Enter on a focused choice must not also re-trigger it.
        event.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useFinishedOnce(finished && live.length > 0, onFinished);

  if (title === undefined)
    return (
      <div className="page-container">
        <EmptyState title="학습 세트를 찾을 수 없어요" action={<Button onClick={onExit}>돌아가기</Button>} />
      </div>
    );
  if (!canBuildQuiz(cards, quizFrontKey) || !live.length)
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
              {wrong.length ? `${total}문제 중 ${correctCount}문제를 맞혔어요.` : '모든 문제의 정답을 골랐어요.'}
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
                const picked = byId.get(answers[q.cardId]);
                return (
                  <li key={q.cardId} className={cn('flex flex-col gap-1 px-4 py-3', i > 0 && 'border-t border-border')}>
                    <p className="line-clamp-2 text-[13px] leading-5 text-muted-foreground">
                      {plainText(card.definitionRichText) || '내용 없음'}
                    </p>
                    <p className="flex items-start gap-1.5 text-[15px] font-semibold leading-[22px] text-success">
                      <Check className="mt-[3px] h-4 w-4 shrink-0" strokeWidth={3} />
                      <span className="min-w-0 break-words">{plainText(card.termRichText) || '이미지 카드'}</span>
                    </p>
                    {picked && (
                      <p className="flex items-start gap-1.5 text-[13px] leading-5 text-destructive">
                        <X className="mt-[2px] h-4 w-4 shrink-0" strokeWidth={3} />
                        <span className="min-w-0 break-words">내 답: {plainText(picked.termRichText) || '이미지 카드'}</span>
                      </p>
                    )}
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
  const backImage = card.backImageUrl || card.imageUrl;
  const isLast = index === live.length - 1;
  const position = ((index + (chosen ? 1 : 0)) / live.length) * 100;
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
          {title} · 뜻 보고 고르기 · {round}회차
        </h1>
        <span className="text-label text-success">정답 {correctCount}개</span>
      </div>
      <div className="flex flex-1 flex-col gap-4 px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-5">
        <section
          aria-label="문제"
          className="flex max-h-[40vh] min-h-[140px] flex-col rounded-sheet border border-[color:var(--surface-border)] bg-card p-[22px] shadow-[0_2px_4px_rgb(23_23_28/0.04),0_16px_40px_rgb(23_23_28/0.06)] dark:shadow-none"
        >
          <span className="self-start rounded-[9px] bg-success-soft px-[13px] py-1.5 text-[11px] font-bold text-success">뜻</span>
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
          {chosen ? (chosen === card.id ? '정답이에요!' : '아쉬워요. 정답을 확인해 보세요.') : '알맞은 앞면을 골라 주세요'}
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
                onClick={() => choose(choiceId)}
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
        <div className="mt-auto pt-2">
          <Button
            onClick={next}
            disabled={!chosen}
            className="w-full"
            rightIcon={<ArrowRight className="h-[18px] w-[18px]" />}
          >
            {isLast ? '결과 보기' : '다음 문제'}
          </Button>
        </div>
      </div>
    </div>
  );
};
