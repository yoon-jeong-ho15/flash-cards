import React, { useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Flashcard } from './Flashcard';
import { StudyComplete } from './StudyComplete';
import { ShortcutBadge } from './ShortcutBadge';
import { ConfirmModal } from '../common/ConfirmModal';
import { EditCardModal } from './EditCardModal';
import { useStudySession } from '../../hooks/useStudySession';
import { Button } from '@/components/ui/button';
import { EmptyState } from '../common/EmptyState';
import { Check, Layers, RotateCcw, ArrowLeft, ArrowRight, X, Plus } from 'lucide-react';
import { useFlashcardStore } from '../../store/useFlashcardStore';

interface StudyViewProps {
  setId?: string;
  folderId?: string;
  onlyDifficult?: boolean;
  shuffle?: boolean;
  onExit: () => void;
  onEditSet: (id: string) => void;
}
export const StudyView: React.FC<StudyViewProps> = ({
  setId,
  folderId,
  onlyDifficult = false,
  shuffle = folderId !== undefined,
  onExit,
  onEditSet,
}) => {
  const session = useStudySession({
    setId,
    folderId,
    onlyDifficult,
    shuffle,
    onExit,
  });
  const {
    set: cardSet,
    folder,
    setCards,
    sessionCards,
    currentIndex,
    sessionCardCount,
    currentCard,
    masteredCount,
    isFlipped,
    round,
    isCompleted,
    actionFeedback,
    direction,
    stepCount,
    isShuffle,
    canGoPrevious,
    isLastCard,
    isFinishModalOpen,
    remainingUnlearnedCount,
    isEditModalOpen,
    isDeleteModalOpen,
    handleFlip,
    handlePrevious,
    handleNext,
    handleRate,
    handleToggleKnow,
    initSession,
    handleRestartUnlearned,
    handleRestartAll,
    closeFinishModal,
    openEditModal,
    closeEditModal,
    openDeleteModal,
    closeDeleteModal,
    handleUpdateCurrentCard,
    handleDeleteCurrentCard,
  } = session;
  const currentSet = useFlashcardStore((state) =>
    state.sets.find((item) => item.id === currentCard?.setId)
  );
  const skipClick = useRef(false);
  const source = folderId !== undefined ? folder : cardSet;
  const sourceType = folderId !== undefined ? '폴더' : '세트';
  if (!source)
    return (
      <div className="page-container">
        <EmptyState
          title="학습 자료를 찾을 수 없어요"
          action={<Button onClick={onExit}>돌아가기</Button>}
        />
      </div>
    );
  if (!setCards.length)
    return (
      <div className="mx-auto max-w-lg px-5 py-16">
        <EmptyState
          icon={<Layers className="h-8 w-8 text-primary" />}
          title="학습할 카드가 없어요"
          description="질문과 답을 입력하면 학습을 시작할 수 있어요."
          action={
            <div className="flex justify-center gap-3">
              <Button variant="secondary" onClick={onExit}>
                돌아가기
              </Button>
              {cardSet && (
                <Button onClick={() => onEditSet(cardSet.id)} leftIcon={<Plus className="h-4 w-4" />}>
                  카드 추가
                </Button>
              )}
            </div>
          }
        />
      </div>
    );
  if (!sessionCards.length)
    return (
      <div className="mx-auto max-w-lg px-5 py-16">
        <EmptyState
          title="학습 세트를 준비했어요"
          description="전체 카드를 한 번 더 복습해 보세요."
          action={
            <Button onClick={() => initSession(false, isShuffle, true)}>전체 카드 복습하기</Button>
          }
        />
      </div>
    );
  if (isCompleted || isFinishModalOpen)
    return (
      <StudyComplete
        set={source}
        sourceType={sourceType}
        totalCards={sessionCardCount}
        difficultCardsCount={Math.max(0, sessionCardCount - masteredCount)}
        roundCount={round}
        onRestartAll={handleRestartAll}
        onRestartDifficultOnly={handleRestartUnlearned}
        onBackToSet={onExit}
        onContinue={closeFinishModal}
      />
    );
  const flip = () => {
    if (!skipClick.current) handleFlip();
  };
  const position = sessionCardCount ? ((currentIndex + 1) / sessionCardCount) * 100 : 0;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[760px] flex-col">
      <header className="flex items-center gap-3 px-3 py-2">
        <button
          type="button"
          onClick={onExit}
          title="학습 나가기 (Esc)"
          aria-label="학습 나가기"
          className="flex h-11 w-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-card"
        >
          <X className="h-[22px] w-[22px]" />
        </button>
        <div
          role="progressbar"
          aria-label="학습 진행"
          aria-valuemin={0}
          aria-valuemax={sessionCardCount}
          aria-valuenow={currentIndex + 1}
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-track"
        >
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${position}%` }} />
        </div>
        <span aria-live="polite" className="shrink-0 rounded-[10px] bg-accent px-2.5 py-[7px] text-[11px] font-bold tabular-nums text-primary">
          카드 {currentIndex + 1}/{sessionCardCount}
        </span>
      </header>
      <div className="flex items-center gap-2 px-5">
        <h1 className="text-label min-w-0 flex-1 truncate">
          {source.title} · {folderId !== undefined ? '폴더 전체' : isShuffle ? '랜덤' : '순서대로'} · {round}회차
        </h1>
        <span className="text-label text-success">기억 {masteredCount}장</span>
      </div>
      <div className="flex min-h-[240px] flex-1 flex-col px-5 pb-6 pt-5">
        {folderId !== undefined && currentSet && (
          <p className="text-label mb-2.5 truncate">현재 세트: {currentSet.title}</p>
        )}
        <div className="relative min-h-[320px] flex-1 lg:max-h-[640px]">
          <div aria-hidden="true" className="absolute inset-x-6 -bottom-4 top-[18px] rounded-sheet bg-card opacity-45" />
          <div aria-hidden="true" className="absolute inset-x-3 -bottom-2 top-[9px] rounded-sheet bg-card opacity-70" />
          <div className="absolute inset-0 overflow-x-clip rounded-sheet">
            <AnimatePresence initial={false} mode="popLayout">
              {currentCard && (
                <motion.div
                  key={`${currentCard.id}-${stepCount}`}
                  initial={{ opacity: 0, x: direction > 0 ? -35 : 35 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: direction > 0 ? 35 : -35 }}
                  transition={{ duration: 0.14, ease: 'easeOut' }}
                  drag="x"
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={0.14}
                  dragMomentum={false}
                  onPointerDownCapture={() => {
                    skipClick.current = false;
                  }}
                  onDragStart={() => {
                    skipClick.current = true;
                  }}
                  onDragEnd={(_, info) => {
                    if (info.offset.x < -65) handleNext();
                    else if (info.offset.x > 65) handlePrevious();
                  }}
                  style={{ touchAction: 'pan-y' }}
                  className="absolute inset-0"
                >
                  <Flashcard
                    card={currentCard}
                    isFlipped={isFlipped}
                    onFlip={flip}
                    onEdit={openEditModal}
                    onDelete={openDeleteModal}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-2.5 px-5 pb-[max(14px,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handlePrevious}
            disabled={!canGoPrevious}
            title="이전 카드 (←)"
            aria-label="이전 카드"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-card text-icon transition-colors hover:text-foreground disabled:opacity-30"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <p className="text-caption flex-1 text-center">
            {isFlipped ? '얼마나 기억했는지 표시해 보세요' : '카드를 옆으로 밀어서 넘길 수 있어요'}
          </p>
          <button
            type="button"
            onClick={handleNext}
            title={isLastCard ? '학습 결과 보기 (→)' : '다음 카드 (→)'}
            aria-label={isLastCard ? '학습 결과 보기' : '다음 카드'}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-card text-icon transition-colors hover:text-foreground"
          >
            <ArrowRight className="h-5 w-5" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" onClick={() => handleRate(false)} leftIcon={<RotateCcw className="h-[18px] w-[18px]" />} className="bg-card hover:bg-accent">
            다시 볼게요
          </Button>
          <Button
            onClick={handleToggleKnow}
            rightIcon={session.isCurrentCardLearned ? <X className="h-[18px] w-[18px]" /> : <Check className="h-[18px] w-[18px]" />}
            variant={session.isCurrentCardLearned ? 'secondary' : 'success'}
            className={session.isCurrentCardLearned ? 'bg-card hover:bg-accent' : undefined}
          >
            {session.isCurrentCardLearned ? '몰라요' : '알아요'}
          </Button>
        </div>
        <span role="status" className="sr-only">
          {actionFeedback === 'know'
            ? '기억한 카드로 저장하고 다음으로 이동했습니다.'
            : actionFeedback === 'unknown'
              ? '다시 볼 카드로 저장하고 다음으로 이동했습니다.'
              : ''}
        </span>
        <ShortcutBadge />
      </div>
      <EditCardModal
        isOpen={isEditModalOpen}
        onClose={closeEditModal}
        card={currentCard}
        onSave={handleUpdateCurrentCard}
        onDelete={openDeleteModal}
      />
      <ConfirmModal
        isOpen={isDeleteModalOpen}
        onClose={closeDeleteModal}
        onConfirm={handleDeleteCurrentCard}
        title="카드 삭제"
        message="이 카드를 세트에서도 삭제할까요? 이 작업은 되돌릴 수 없습니다."
        confirmText="카드 삭제"
        isDanger
      />
    </div>
  );
};
