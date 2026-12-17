import { selectSetCards, selectFolderCards } from '../store/cardSelectors';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Card, CardSet, Folder } from '../types';
import { familiarityLevel } from '@flashcards/types';
import { useFlashcardStore } from '../store/useFlashcardStore';
import { sortCardsByOrder } from '../services/flashcardService';
import { useStudyShortcuts } from './useStudyShortcuts';

interface UseStudySessionOptions {
  setId?: string;
  folderId?: string;
  /** Today's bundle: these cards in this order, across sets. Overrides setId/folderId; no shuffle or filter. */
  todayIds?: string[];
  onlyDifficult?: boolean;
  shuffle?: boolean;
  onExit: () => void;
}

export type StudyActionType = 'again' | null;

function shuffleCards<T>(array: T[]): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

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
  isShake: boolean;
  isCompleted: boolean;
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
  initSession: (
    onlyDifficultCards?: boolean,
    shouldShuffle?: boolean,
    resetRound?: boolean
  ) => void;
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
  todayIds,
  onlyDifficult: onlyDifficultOption = false,
  shuffle: shuffleOption = folderId !== undefined,
  onExit,
}: UseStudySessionOptions): StudySessionState => {
  const isToday = todayIds !== undefined;
  const onlyDifficult = isToday ? false : onlyDifficultOption;
  const shuffle = isToday ? false : shuffleOption;
  const todayKey = todayIds?.join('\n');
  const cardSet = useFlashcardStore((state) => state.sets.find((item) => item.id === setId));
  const folder = useFlashcardStore((state) => state.folders.find((item) => item.id === folderId));
  const sets = useFlashcardStore((state) => state.sets);
  const cards = useFlashcardStore((state) => state.cards);
  const selectSourceCards = useCallback(
    (state: { cards: Card[]; sets: CardSet[] }) => {
      if (todayKey !== undefined) {
        const byId = new Map(state.cards.map((card) => [card.id, card]));
        return todayKey.split('\n').map((id) => byId.get(id)).filter((card): card is Card => Boolean(card));
      }
      return folderId !== undefined
        ? selectFolderCards(state, folderId)
        : selectSetCards(state, setId ?? '');
    },
    [setId, folderId, todayKey]
  );
  // Today's bundle keeps its picked order; sets and folders use the card order.
  const ordered = useCallback((list: Card[]) => (todayKey !== undefined ? list : sortCardsByOrder(list)), [todayKey]);
  const setCards = useMemo(
    () => selectSourceCards({ cards, sets }),
    [cards, sets, selectSourceCards]
  );
  const updateCard = useFlashcardStore((state) => state.updateCard);
  const deleteCard = useFlashcardStore((state) => state.deleteCard);

  const [sessionCardIds, setSessionCardIds] = useState<string[]>([]);
  // '다시 볼게요' 표시는 이번 세션 안에서만 쓰고 저장하지 않습니다.
  const [againIds, setAgainIds] = useState<string[]>([]);
  const sessionCards = useMemo(() => {
    const byId = new Map(setCards.map((card) => [card.id, card]));
    return sessionCardIds.map((id) => byId.get(id)).filter((card): card is Card => Boolean(card));
  }, [sessionCardIds, setCards]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isFlipped, setIsFlipped] = useState<boolean>(false);
  const [isCompleted, setIsCompleted] = useState<boolean>(false);
  const [isFinishModalOpen, setIsFinishModalOpen] = useState<boolean>(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [round, setRound] = useState<number>(1);
  const [actionFeedback, setActionFeedback] = useState<StudyActionType>(null);
  const [direction, setDirection] = useState<number>(0);
  const [stepCount, setStepCount] = useState<number>(0);

  const lastRatingRef = useRef<string | null>(null);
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

  const applySession = useCallback(
    (targetCards: Card[], shouldShuffle: boolean, resetRound: boolean) => {
      setSessionCardIds(
        (shouldShuffle ? shuffleCards(targetCards) : targetCards).map((card) => card.id)
      );
      setAgainIds([]);
      setCurrentIndex(0);
      setIsFlipped(false);
      setIsCompleted(false);
      setIsFinishModalOpen(false);
      setDirection(0);
      setActionFeedback(null);
      setStepCount(0);
      lastRatingRef.current = null;
      if (resetRound) {
        setRound(1);
      }
    },
    []
  );

  // 세트 학습의 onlyDifficult는 '익숙함'이 아닌 카드만 고르고, 없으면 전체로 시작합니다. 폴더 학습은 항상 전체입니다.
  const initSession = useCallback(
    (onlyDifficultCards = onlyDifficult, shouldShuffle = shuffle, resetRound = false) => {
      const storeCards = ordered(selectSourceCards(useFlashcardStore.getState()));
      let targetCards = storeCards;
      if (onlyDifficultCards && folderId === undefined) {
        const difficult = storeCards.filter(
          (card) => familiarityLevel(card.familiarity) !== 'familiar'
        );
        if (difficult.length > 0) targetCards = difficult;
      }
      applySession(targetCards, shouldShuffle, resetRound);
    },
    [folderId, onlyDifficult, selectSourceCards, shuffle, applySession, ordered]
  );

  // 세션 진입 시 (또는 세트/모드 변경 시) 1회만 초기화하여 학습 중 store 변경으로 인한 리셋 방지
  const lastInitParamsRef = useRef<string>('');

  useEffect(() => {
    const currentParamKey = JSON.stringify([setId, folderId, todayKey, shuffle, onlyDifficult]);
    if (setCards.length > 0 && lastInitParamsRef.current !== currentParamKey) {
      lastInitParamsRef.current = currentParamKey;
      initSession(onlyDifficult, shuffle, true);
    }
  }, [setId, folderId, todayKey, shuffle, onlyDifficult, setCards.length, initSession]);

  useEffect(() => {
    setCurrentIndex((index) => Math.min(index, Math.max(0, sessionCards.length - 1)));
  }, [sessionCards.length]);

  // 카드 뒤집기
  const handleFlip = useCallback(() => {
    setIsFlipped((prev) => !prev);
  }, []);

  // "이전 카드" (왼쪽 화살표)
  const handlePrevious = useCallback(() => {
    if (currentIndex <= 0) return;
    setCurrentIndex((prev) => prev - 1);
    setIsFlipped(false);
    setDirection(1); // 이전 방향 애니메이션
    setStepCount((c) => c + 1);
  }, [currentIndex]);

  // "다음 카드" (오른쪽 화살표) - 마지막 카드일 경우 재학습/종료 모달 호출
  const handleNext = useCallback(() => {
    if (sessionCards.length === 0) return;
    if (currentIndex >= sessionCards.length - 1) {
      setIsFinishModalOpen(true);
      return;
    }
    setCurrentIndex((prev) => prev + 1);
    setIsFlipped(false);
    setDirection(-1); // 다음 방향 애니메이션
    setStepCount((c) => c + 1);
  }, [currentIndex, sessionCards.length]);

  // '다시 볼게요': 이번 라운드의 다시 볼 카드로 표시하고 다음으로 넘깁니다. 저장하지 않습니다.
  const handleAgain = useCallback(() => {
    const card = sessionCards[currentIndex];
    const key = `${card?.id}:${stepCount}`;
    if (!card || isFinishModalOpen || lastRatingRef.current === key) return;
    lastRatingRef.current = key;
    setAgainIds((ids) => (ids.includes(card.id) ? ids : [...ids, card.id]));
    triggerFeedback('again');
    handleNext();
  }, [sessionCards, currentIndex, stepCount, isFinishModalOpen, triggerFeedback, handleNext]);

  // 다시 볼 카드만으로 다음 라운드를 시작합니다.
  const handleRestartAgain = useCallback(() => {
    const marked = new Set(againIds);
    const storeCards = ordered(selectSourceCards(useFlashcardStore.getState()));
    applySession(
      storeCards.filter((card) => marked.has(card.id)),
      shuffle,
      false
    );
    setRound((r) => r + 1);
  }, [againIds, selectSourceCards, shuffle, applySession, ordered]);

  // 전체 카드 다시 학습 (모달에서 전체 재학습 선택 시)
  const handleRestartAll = useCallback(() => {
    initSession(false, shuffle, true);
  }, [initSession, shuffle]);

  const closeFinishModal = useCallback(() => {
    lastRatingRef.current = null;
    setIsFinishModalOpen(false);
  }, []);

  const openFinishModal = useCallback(() => {
    setIsFinishModalOpen(true);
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

  const currentCard =
    sessionCards.length > 0 && currentIndex < sessionCards.length
      ? sessionCards[currentIndex]
      : null;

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

    const cardIdToDelete = currentCard.id;

    // 1. 스토어에서 카드 삭제
    try { await deleteCard(cardIdToDelete); } catch { return; }

    // 2. 세션 카드 목록에서 제거
    setSessionCardIds((prev) => prev.filter((id) => id !== cardIdToDelete));

    // 3. 인덱스 보정
    setCurrentIndex((prevIndex) => {
      const nextLength = sessionCards.length - 1;
      if (nextLength <= 0) return 0;
      if (prevIndex >= nextLength) return Math.max(0, nextLength - 1);
      return prevIndex;
    });

    setIsFlipped(false);
    closeDeleteModal();
    closeEditModal();
  }, [currentCard, deleteCard, sessionCards.length, closeDeleteModal, closeEditModal]);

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

  const againCount = useMemo(
    () => sessionCards.filter((card) => againIds.includes(card.id)).length,
    [sessionCards, againIds]
  );
  const sessionCardCount = sessionCards.length;
  const canGoPrevious = currentIndex > 0;
  const isLastCard = sessionCards.length > 0 && currentIndex >= sessionCards.length - 1;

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
    isShake: false,
    isCompleted,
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
    initSession,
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
