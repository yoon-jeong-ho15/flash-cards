import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { QUIZ_MODE_LABEL, isListAnswerCorrect, listAnswerCount, type TodaySource } from '@flashcards/types';
import { useQuizKeys } from '../../hooks/useQuizKeys';
import { useQuizSource } from '../../hooks/useQuizSource';
import { useQuizSession } from '../../hooks/useQuizSession';
import { Button } from '@/components/ui/button';
import { QuizQuestionCard } from './QuizQuestionCard';
import { QuizScreen } from './QuizScreen';
import { cardListItems, isListQuestionOutdated, listQuiz, plainText } from '@flashcards/shared';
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
  const source = useQuizSource(setId, today, folderId);
  const quiz = useQuizSession(listQuiz, {
    cards: source.cards,
    onlyIds: source.onlyIds,
    answeredEarlier: source.answeredEarlier,
    onFinished,
  });
  const { question, answer: submitted, answers, outcome, submit: submitAnswer } = quiz;
  // Picks not submitted yet; looking back at earlier questions keeps them.
  const [picked, setPicked] = useState<number[]>([]);
  const need = question ? listAnswerCount(question) : 0;
  const full = picked.length >= need;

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

  useQuizKeys({
    asking: question !== undefined,
    answered: submitted !== undefined,
    onExit,
    onPrevious: quiz.previous,
    onNext: quiz.next,
    onDontKnow: giveUp,
    onSubmit: submit,
  });

  return (
    <QuizScreen
      source={source}
      quiz={quiz}
      mode={QUIZ_MODE_LABEL.list}
      requirement="뒷면에 항목을 한 줄씩 적은 카드가 여러 장 있어야 테스트를 만들 수 있어요."
      summary={outcome.wrong.length ? `${outcome.total}문제 중 ${outcome.correctCount}문제의 항목을 모두 골랐어요.` : '모든 문제의 항목을 빠짐없이 골랐어요.'}
      onDontKnow={giveUp}
      onExit={onExit}
      onNewRound={() => setPicked([])}
      submitButton={
        <Button onClick={submit} disabled={!full} className="min-w-0 flex-[3]" leftIcon={<Check className="h-[18px] w-[18px]" />}>
          확인 ({picked.length}/{need})
        </Button>
      }
      stickyActions
      renderQuestion={(question, card) => {
        const mine = new Set(submitted ?? picked);
        const right = submitted ? isListAnswerCorrect(question, submitted) : false;
        return (
          <>
            <QuizQuestionCard card={card} side="front" answered={submitted !== undefined} itemCount={need} />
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
            {submitted && isListQuestionOutdated(question, card) && (
              <p role="status" className="text-caption text-center">
                카드를 수정했어요. 보기에는 다음 테스트부터 반영돼요.
              </p>
            )}
            <div role="group" aria-label="보기" className="grid gap-2 sm:grid-cols-2">
              {question.choices.map((choice, at) => {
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
          </>
        );
      }}
      renderWrong={(card, q) => {
        const mine = new Set(answers[card.id]);
        // Without its question, only the card's items are left to show.
        const choices = q?.choices ?? cardListItems(card).map((text) => ({ text, correct: true }));
        const hits = choices.filter((c, at) => c.correct && mine.has(at)).length;
        return (
          <div className="flex flex-col gap-1.5">
            <p className="flex items-baseline gap-2">
              <span className="min-w-0 break-words text-[15px] font-semibold leading-[22px]">
                {plainText(card.termRichText) || '이미지 카드'}
              </span>
              <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
                {q && (mine.size ? `${listAnswerCount(q)}개 중 ${hits}개 맞힘` : '모르겠어요')}
              </span>
            </p>
            <ul className="flex flex-col gap-1">
              {choices.map((choice, at) =>
                choice.correct ? (
                  <li
                    key={at}
                    className={cn('flex items-start gap-1.5 text-[13px] leading-5', !q || mine.has(at) ? 'text-success' : 'text-warm')}
                  >
                    <Check className="mt-[2px] h-4 w-4 shrink-0" strokeWidth={3} />
                    <span className="min-w-0 break-words">
                      {choice.text}
                      {q && !mine.has(at) && <span className="ml-1.5 text-xs font-semibold">놓침</span>}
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
          </div>
        );
      }}
    />
  );
};
