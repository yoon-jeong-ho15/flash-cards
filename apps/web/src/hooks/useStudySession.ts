import { selectSetCards } from '../store/cardSelectors';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Card, CardSet, Folder } from '../types';
import { markAgain, reconcileSession, startSession, stepSession } from '@flashcards/types';
import { folderCards, sortCards } from '@flashcards/shared';
import { useFlashcardStore } from '../store/useFlashcardStore';
import { useStudyShortcuts } from './useStudyShortcuts';

interface UseStudySessionOptions {
  setId?: string;
  folderId?: string;
  notRememberedOnly?: boolean;
  shuffle?: boolean;
  onExit: () => void;
}

export type StudyActionType = 'again' | null;

export interface StudySessionState {
  set: CardSet | undefined;
  folder: Folder | undefined;
  setCards: Card[];
  sessionCards: Card[];
  currentIndex: number;
  currentCard: Card | null;
  sessionCardCount: number;
  againCount: number;
  isFlipped: boolean;
  round: number;
  actionFeedback: StudyActionType;
  direction: number;
  stepCount: number;
  isShuffle: boolean;
  canGoPrevious: boolean;
  isLastCard: boolean;
  isFinishModalOpen: boolean;
  isEditModalOpen: boolean;
  isDeleteModalOpen: boolean;
  handleFlip: () => void;
  handlePrevious: () => void;
  handleNext: () => void;
  handleAgain: () => void;
  handleRestartAgain: () => void;
  handleRestartAll: () => void;
  closeFinishModal: () => void;
  openFinishModal: () => void;
  openEditModal: () => void;
  closeEditModal: () => void;
  openDeleteModal: () => void;
  closeDeleteModal: () => void;
  handleUpdateCurrentCard: (updates: { termRichText: string; definitionRichText: string }) => void;
  handleDeleteCurrentCard: () => void;
}

export const useStudySession = ({
  setId,
  folderId,
  notRememberedOnly = false,
  shuffle = folderId !== undefined,
  onExit,
}: UseStudySessionOptions): StudySessionState => {
  const cardSet = useFlashcardStore((state) => state.sets.find((item) => item.id === setId));
  const folder = useFlashcardStore((state) => state.folders.find((item) => item.id === folderId));
  const sets = useFlashcardStore((state) => state.sets);
  const cards = useFlashcardStore((state) => state.cards);
  const selectSourceCards = useCallback(
    (state: { cards: Card[]; sets: CardSet[] }) => {
      return folderId !== undefined
        ? folderCards(state.cards, state.sets, folderId)
        : selectSetCards(state, setId ?? '');
    },
    [setId, folderId]
  );
  const setCards = useMemo(
    () => selectSourceCards({ cards, sets }),
    [cards, sets, selectSourceCards]
  );
  const updateCard = useFlashcardStore((state) => state.updateCard);
  const deleteCard = useFlashcardStore((state) => state.deleteCard);

  const [stored, setStored] = useState(() => startSession([]));
  // 삭제된 카드를 빼고 지금 보던 카드의 위치를 맞춥니다.
  const session = useMemo(() => reconcileSession(stored, setCards), [stored, setCards]);
  const { index: currentIndex, flipped: isFlipped, round, again } = session;
  const isFinishModalOpen = session.finished && session.ids.length > 0;
  const sessionCards = useMemo(() => {
    const byId = new Map(setCards.map((card) => [card.id, card]));
    return session.ids.map((id) => byId.get(id)).filter((card): card is Card => Boolean(card));
  }, [session.ids, setCards]);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [actionFeedback, setActionFeedback] = useState<StudyActionType>(null);
  const [direction, setDirection] = useState<number>(0);
  const [stepCount, setStepCount] = useState<number>(0);

  const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerFeedback = useCallback((type: StudyActionType) => {
    setActionFeedback(type);
    if (feedbackTimeoutRef.current) {
      clearTimeout(feedbackTimeoutRef.current);
    }
    feedbackTimeoutRef.current = setTimeout(() => {
      setActionFeedback(null);
    }, 200);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current);
    };
  }, []);

  const start = useCallback(
    (onlyNotRemembered: boolean, nextRound = 1, onlyIds?: string[]) => {
      const latest = sortCards(selectSourceCards(useFlashcardStore.getState()));
      setStored(startSession(latest, shuffle, onlyNotRemembered, nextRound, onlyIds));
      setDirection(0);
      setActionFeedback(null);
      setStepCount(0);
    },
    [selectSourceCards, shuffle]
  );

  useEffect(() => {
    setStored((previous) => reconcileSession(previous, setCards));
  }, [setCards]);

  // 세션 진입 시 (또는 세트/모드 변경 시) 1회만 초기화하여 학습 중 store 변경으로 인한 리셋 방지
  const lastInitParamsRef = useRef<string>('');

  useEffect(() => {
    const currentParamKey = JSON.stringify([setId, folderId, shuffle, notRememberedOnly]);
    if (setCards.length > 0 && lastInitParamsRef.current !== currentParamKey) {
      lastInitParamsRef.current = currentParamKey;
      // 폴더 학습은 항상 전체 카드입니다. '잘 기억함'이 아닌 카드가 없으면 세트도 전체로 시작합니다.
      start(notRememberedOnly && folderId === undefined);
    }
  }, [setId, folderId, shuffle, notRememberedOnly, setCards.length, start]);

  // 카드 뒤집기
  const handleFlip = useCallback(() => {
    setStored((previous) => ({ ...previous, flipped: !previous.flipped }));
  }, []);

  // "이전 카드" (왼쪽 화살표)
  const handlePrevious = useCallback(() => {
    if (currentIndex <= 0) return;
    setStored((previous) => stepSession(previous, -1));
    setDirection(1); // 이전 방향 애니메이션
    setStepCount((c) => c + 1);
  }, [currentIndex]);

  const isLastCard = sessionCards.length > 0 && currentIndex >= sessionCards.length - 1;
  const animateNext = useCallback(() => {
    if (isLastCard) return;
    setDirection(-1); // 다음 방향 애니메이션
    setStepCount((c) => c + 1);
  }, [isLastCard]);

  // "다음 카드" (오른쪽 화살표) - 마지막 카드에서는 학습 결과를 보여 줍니다.
  const handleNext = useCallback(() => {
    if (sessionCards.length === 0) return;
    setStored((previous) => stepSession(previous, 1));
    animateNext();
  }, [sessionCards.length, animateNext]);

  // '다시 볼게요': 이번 라운드의 다시 볼 카드로 표시하고 다음으로 넘깁니다. 저장하지 않습니다.
  const currentId = session.ids[currentIndex];
  const handleAgain = useCallback(() => {
    if (!currentId || isFinishModalOpen) return;
    // 같은 카드에서 두 번 눌려도 다음 카드를 건너뛰지 않습니다.
    setStored((previous) =>
      !previous.finished && previous.ids[previous.index] === currentId ? markAgain(previous, currentId) : previous
    );
    triggerFeedback('again');
    animateNext();
  }, [currentId, isFinishModalOpen, triggerFeedback, animateNext]);

  // 다시 볼 카드만으로 다음 라운드를 시작합니다.
  const handleRestartAgain = useCallback(() => start(false, round + 1, again), [start, round, again]);

  // 전체 카드 다시 학습
  const handleRestartAll = useCallback(() => start(false), [start]);

  const closeFinishModal = useCallback(() => {
    setStored((previous) => ({ ...previous, finished: false }));
  }, []);

  const openFinishModal = useCallback(() => {
    setStored((previous) => ({ ...previous, finished: true }));
  }, []);

  const openEditModal = useCallback(() => {
    setIsEditModalOpen(true);
  }, []);

  const closeEditModal = useCallback(() => {
    setIsEditModalOpen(false);
  }, []);

  const openDeleteModal = useCallback(() => {
    setIsDeleteModalOpen(true);
  }, []);

  const closeDeleteModal = useCallback(() => {
    setIsDeleteModalOpen(false);
  }, []);

  const currentCard = sessionCards[currentIndex] ?? null;

  // 카드 내용 즉석 수정 핸들러
  const handleUpdateCurrentCard = useCallback(
    async (updates: { termRichText: string; definitionRichText: string }) => {
      if (!currentCard) return;

      // 1. 스토어 갱신
      try { await updateCard(currentCard.id, updates); } catch { return; }

      closeEditModal();
    },
    [currentCard, updateCard, closeEditModal]
  );

  // 카드 즉석 삭제 핸들러
  const handleDeleteCurrentCard = useCallback(async () => {
    if (!currentCard) return;

    // 스토어에서 지우면 세션 목록과 위치는 reconcileSession이 맞춥니다.
    try { await deleteCard(currentCard.id); } catch { return; }
    closeDeleteModal();
    closeEditModal();
  }, [currentCard, deleteCard, closeDeleteModal, closeEditModal]);

  useStudyShortcuts({
    isFinishModalOpen,
    isDeleteModalOpen,
    isEditModalOpen,
    canEdit: Boolean(currentCard),
    onCloseFinishModal: closeFinishModal,
    onCloseDeleteModal: closeDeleteModal,
    onCloseEditModal: closeEditModal,
    onOpenEditModal: openEditModal,
    onFlip: handleFlip,
    onPrevious: handlePrevious,
    onNext: handleNext,
    onExit,
  });

  const againCount = again.length;
  const sessionCardCount = sessionCards.length;
  const canGoPrevious = currentIndex > 0;

  return {
    set: cardSet,
    folder,
    setCards,
    sessionCards,
    currentIndex,
    currentCard,
    sessionCardCount,
    againCount,
    isFlipped,
    round,
    actionFeedback,
    direction,
    stepCount,
    isShuffle: shuffle,
    canGoPrevious,
    isLastCard,
    isFinishModalOpen,
    isEditModalOpen,
    isDeleteModalOpen,
    handleFlip,
    handlePrevious,
    handleNext,
    handleAgain,
    handleRestartAgain,
    handleRestartAll,
    closeFinishModal,
    openFinishModal,
    openEditModal,
    closeEditModal,
    openDeleteModal,
    closeDeleteModal,
    handleUpdateCurrentCard,
    handleDeleteCurrentCard,
  };
};
