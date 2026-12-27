import React from 'react';
import { Check, X } from 'lucide-react';
import { useQuizKeys } from '../../hooks/useQuizKeys';
import { useQuizSource } from '../../hooks/useQuizSource';
import { useQuizSession } from '../../hooks/useQuizSession';
import { RichTextViewer } from '../editor/RichTextViewer';
import { ImageWithSkeleton } from '../common/ImageWithSkeleton';
import { QuizQuestionCard } from './QuizQuestionCard';
import { QuizScreen } from './QuizScreen';
import { choiceQuiz, plainText } from '@flashcards/shared';
import type { TodaySource } from '@flashcards/types';
import { cn } from '@/lib/utils';

interface QuizViewProps {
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
}

/** Multiple-choice test: the card's back is the question, and its front is picked among four. */
export const QuizView: React.FC<QuizViewProps> = ({ setId, folderId, oftenWrong, today, onExit, onFinished }) => {
  const source = useQuizSource(setId, today, folderId, oftenWrong);
  const quiz = useQuizSession(choiceQuiz, {
    cards: source.cards,
    onlyIds: source.onlyIds,
    answeredEarlier: source.answeredEarlier,
    onFinished,
  });
  const { byId, question, answer: chosen, answers, outcome, submit } = quiz;
  const giveUp = () => submit(choiceQuiz.dontKnow);

  useQuizKeys({
    asking: question !== undefined,
    answered: chosen !== undefined,
    onExit,
    onPrevious: quiz.previous,
    onNext: quiz.next,
    onDontKnow: giveUp,
    choiceCount: question?.choiceIds.length,
    onChoose: (at) => question && submit(question.choiceIds[at]),
  });

  return (
    <QuizScreen
      source={source}
      quiz={quiz}
      mode="뜻 보고 고르기"
      requirement={
        oftenWrong && !source.onlyIds?.length
          ? '지금은 자주 틀리는 카드가 없어요.'
          : '앞면이 서로 다른 카드가 2장 이상 있어야 테스트를 만들 수 있어요.'
      }
      summary={outcome.wrong.length ? `${outcome.total}문제 중 ${outcome.correctCount}문제를 맞혔어요.` : '모든 문제의 정답을 골랐어요.'}
      onDontKnow={giveUp}
      onExit={onExit}
      renderQuestion={(question, card) => (
        <>
          <QuizQuestionCard card={card} side="back" answered={chosen !== undefined} lapses={oftenWrong ? card.memory?.lapses : undefined} />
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
            {question.choiceIds.map((choiceId, i) => {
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
        </>
      )}
      renderWrong={(card) => {
        const picked = byId.get(answers[card.id]);
        const gaveUp = answers[card.id] === choiceQuiz.dontKnow;
        return (
          <div className="flex flex-col gap-1">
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
          </div>
        );
      }}
    />
  );
};
