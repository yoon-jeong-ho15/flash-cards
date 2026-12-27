import { useEffect, useMemo, useRef, useState } from 'react';
import { OFTEN_WRONG_LABEL, TODAY_BUNDLE_LABEL, bundlePool, oftenWrongIds, type AnsweredEarlier, type TodaySource } from '@flashcards/types';
import { folderCards, wholeBundleIds } from '@flashcards/shared';
import type { Card } from '../types';
import { selectSetCards } from '../store/cardSelectors';
import { useFlashcardStore } from '../store/useFlashcardStore';

/** Where a quiz screen takes its cards from: one set, a whole folder, a folder's often-wrong cards, or today's bundle. */
export interface QuizSource {
  /** Undefined when the set or folder no longer exists. */
  title: string | undefined;
  /** Every card choices may come from. */
  cards: Card[];
  /** Cards to ask; undefined asks every card. */
  onlyIds: string[] | undefined;
  /** Cards of today's bundle answered on an earlier visit. */
  answeredEarlier?: AnsweredEarlier;
  backLabel: string;
}

const noCards: Card[] = [];

/** A quiz's cards: the set's own, every card of the folder's sets, or for a bundle every card of the bundle's sets with only the bundle asked. */
export function useQuizSource(
  setId: string | undefined,
  today: TodaySource | undefined,
  folderId?: string,
  /** Asks only the folder's often-wrong cards. */
  oftenWrong?: boolean
): QuizSource {
  const title = useFlashcardStore((state) =>
    today
      ? TODAY_BUNDLE_LABEL[today.bundle]
      : folderId
        ? state.folders.find((item) => item.id === folderId)?.title
        : state.sets.find((item) => item.id === setId)?.title
  );
  const setCards = useFlashcardStore((state) => (today || folderId ? noCards : selectSetCards(state, setId ?? '')));
  const allCards = useFlashcardStore((state) => state.cards);
  const sets = useFlashcardStore((state) => state.sets);
  const todayKey = today?.ids.join('\n');
  const onlyIds = useMemo(() => (todayKey === undefined ? undefined : todayKey.split('\n').filter(Boolean)), [todayKey]);
  const answeredEarlier = today?.answeredEarlier;
  // The whole bundle: the result lists the cards answered earlier too, and a new round asks them again.
  const bundleIds = useMemo(() => wholeBundleIds(onlyIds, answeredEarlier), [onlyIds, answeredEarlier]);
  const pool = useMemo(() => (bundleIds ? bundlePool(allCards, bundleIds) : noCards), [allCards, bundleIds]);
  const inFolder = useMemo(
    () => (folderId && !today ? folderCards(allCards, sets, folderId) : noCards),
    [folderId, today, sets, allCards]
  );
  // Picked once: answers change what the cards remember, but not which cards this visit asks.
  const [oftenWrongOnly] = useState(() => (oftenWrong && folderId ? oftenWrongIds(inFolder, Date.now()) : undefined));
  if (today) return { title, cards: pool, onlyIds, answeredEarlier, backLabel: '오늘로 돌아가기' };
  if (folderId && oftenWrongOnly)
    return { title: title && OFTEN_WRONG_LABEL, cards: inFolder, onlyIds: oftenWrongOnly, backLabel: '폴더로 돌아가기' };
  if (folderId) return { title, cards: inFolder, onlyIds, backLabel: '폴더로 돌아가기' };
  return { title, cards: setCards, onlyIds, backLabel: '세트로 돌아가기' };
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
