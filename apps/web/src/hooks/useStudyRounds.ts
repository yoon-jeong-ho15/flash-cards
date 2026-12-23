import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { markAgain, reconcileSession, startSession, stepSession } from '@flashcards/types';
import type { Card } from '../types';

export type StudyActionType = 'again' | null;

/** 버튼을 누른 결과를 잠깐 보여 줍니다. */
function useActionFeedback() {
  const [actionFeedback, setActionFeedback] = useState<StudyActionType>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerFeedback = useCallback((type: StudyActionType) => {
    setActionFeedback(type);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setActionFeedback(null), 200);
  }, []);
  const clearFeedback = useCallback(() => setActionFeedback(null), []);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  return { actionFeedback, triggerFeedback, clearFeedback };
}

interface UseStudyRoundsOptions {
  sourceCards: Card[];
  readLatestCards: () => Card[];
  shuffle: boolean;
  /** 첫 라운드를 '잘 기억함'이 아닌 카드로만 시작합니다. */
  onlyNotRemembered: boolean;
  /** 값이 바뀌면 새 학습을 시작합니다. */
  sessionKey: string;
}

/** 카드를 넘기고 뒤집는 학습 라운드. 진행 상황은 저장하지 않습니다. */
export function useStudyRounds({
  sourceCards,
  readLatestCards,
  shuffle,
  onlyNotRemembered,
  sessionKey,
}: UseStudyRoundsOptions) {
  const [stored, setStored] = useState(() => startSession([]));
  // 삭제된 카드를 빼고 지금 보던 카드의 위치를 맞춥니다.
  const session = useMemo(() => reconcileSession(stored, sourceCards), [stored, sourceCards]);
  const { index: currentIndex, flipped: isFlipped, round, again } = session;
  const isFinishModalOpen = session.finished && session.ids.length > 0;
  const sessionCards = useMemo(() => {
    const byId = new Map(sourceCards.map((card) => [card.id, card]));
    return session.ids.map((id) => byId.get(id)).filter((card): card is Card => Boolean(card));
  }, [session.ids, sourceCards]);
  const [direction, setDirection] = useState<number>(0);
  const [stepCount, setStepCount] = useState<number>(0);
  const { actionFeedback, triggerFeedback, clearFeedback } = useActionFeedback();

  const start = useCallback(
    (onlyNotRememberedCards: boolean, nextRound = 1, onlyIds?: string[]) => {
      setStored(startSession(readLatestCards(), shuffle, onlyNotRememberedCards, nextRound, onlyIds));
      setDirection(0);
      clearFeedback();
      setStepCount(0);
    },
    [readLatestCards, shuffle, clearFeedback]
  );

  useEffect(() => {
    setStored((previous) => reconcileSession(previous, sourceCards));
  }, [sourceCards]);

  // 세션 진입 시 (또는 세트/모드 변경 시) 1회만 초기화하여 학습 중 store 변경으로 인한 리셋 방지
  const startedKeyRef = useRef<string>('');
  useEffect(() => {
    if (sourceCards.length > 0 && startedKeyRef.current !== sessionKey) {
      startedKeyRef.current = sessionKey;
      start(onlyNotRemembered);
    }
  }, [sessionKey, onlyNotRemembered, sourceCards.length, start]);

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

  return {
    sessionCards,
    currentIndex,
    currentCard: sessionCards[currentIndex] ?? null,
    sessionCardCount: sessionCards.length,
    againCount: again.length,
    isFlipped,
    round,
    actionFeedback,
    direction,
    stepCount,
    canGoPrevious: currentIndex > 0,
    isLastCard,
    isFinishModalOpen,
    handleFlip,
    handlePrevious,
    handleNext,
    handleAgain,
    handleRestartAgain,
    handleRestartAll,
    closeFinishModal,
    openFinishModal,
  };
}
