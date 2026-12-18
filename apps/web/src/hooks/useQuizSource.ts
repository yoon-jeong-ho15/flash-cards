import { useEffect, useMemo, useRef } from 'react';
import { TODAY_BUNDLE_LABEL, bundlePool, type TodayBundleKind } from '@flashcards/types';
import type { Card } from '../types';
import { selectFolderCards, selectSetCards } from '../store/cardSelectors';
import { useFlashcardStore } from '../store/useFlashcardStore';

/** Where a quiz screen takes its cards from: one set, a whole folder, or today's bundle (asked cards in picked order). */
export interface TodaySource {
  bundle: TodayBundleKind;
  ids: string[];
}

export interface QuizSource {
  /** Undefined when the set or folder no longer exists. */
  title: string | undefined;
  /** Every card choices may come from. */
  cards: Card[];
  /** Cards to ask; undefined asks every card. */
  onlyIds: string[] | undefined;
  backLabel: string;
}

const noCards: Card[] = [];

/** A quiz's cards: the set's own, every card of the folder's sets, or for a bundle every card of the bundle's sets with only the bundle asked. */
export function useQuizSource(
  setId: string | undefined,
  today: TodaySource | undefined,
  folderId?: string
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
  const pool = useMemo(() => (onlyIds ? bundlePool(allCards, onlyIds) : noCards), [allCards, onlyIds]);
  const folderCards = useMemo(
    () => (folderId && !today ? selectFolderCards({ sets, cards: allCards }, folderId) : noCards),
    [folderId, today, sets, allCards]
  );
  if (today) return { title, cards: pool, onlyIds, backLabel: '오늘로 돌아가기' };
  if (folderId) return { title, cards: folderCards, onlyIds, backLabel: '폴더로 돌아가기' };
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
