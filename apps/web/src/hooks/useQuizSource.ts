import { useEffect, useMemo, useRef } from 'react';
import { REVIEW_BUNDLE_LABEL, bundlePool, type ReviewBundleKind } from '@flashcards/types';
import type { Card } from '../types';
import { selectSetCards } from '../store/cardSelectors';
import { useFlashcardStore } from '../store/useFlashcardStore';

/** Where a quiz screen takes its cards from: one set, or today's bundle (asked cards in picked order). */
export interface TodaySource {
  bundle: ReviewBundleKind;
  ids: string[];
}

export interface QuizSource {
  /** Undefined when the set no longer exists. */
  title: string | undefined;
  /** Every card choices may come from. */
  cards: Card[];
  /** Cards to ask; undefined asks every card. */
  onlyIds: string[] | undefined;
  backLabel: string;
}

const noCards: Card[] = [];

/** A quiz's cards: the set's own, or for a bundle every card of the bundle's sets with only the bundle asked. */
export function useQuizSource(setId: string | undefined, today: TodaySource | undefined): QuizSource {
  const title = useFlashcardStore((state) =>
    today ? REVIEW_BUNDLE_LABEL[today.bundle] : state.sets.find((item) => item.id === setId)?.title
  );
  const setCards = useFlashcardStore((state) => (today ? noCards : selectSetCards(state, setId ?? '')));
  const allCards = useFlashcardStore((state) => state.cards);
  const todayKey = today?.ids.join('\n');
  const onlyIds = useMemo(() => (todayKey === undefined ? undefined : todayKey.split('\n').filter(Boolean)), [todayKey]);
  const pool = useMemo(() => (onlyIds ? bundlePool(allCards, onlyIds) : noCards), [allCards, onlyIds]);
  return { title, cards: today ? pool : setCards, onlyIds, backLabel: today ? '오늘로 돌아가기' : '세트로 돌아가기' };
}

/** Calls `onFinished` once, the first time the result screen shows. */
export function useFinishedOnce(finished: boolean, onFinished: (() => void) | undefined) {
  const called = useRef(false);
  useEffect(() => {
    if (!finished || called.current || !onFinished) return;
    called.current = true;
    onFinished();
  }, [finished, onFinished]);
}
