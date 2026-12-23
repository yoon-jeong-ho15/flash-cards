import { useCallback, useMemo } from 'react';
import { folderCards, sortCards } from '@flashcards/shared';
import type { Card, CardSet } from '../types';
import { selectSetCards } from '../store/cardSelectors';
import { useFlashcardStore } from '../store/useFlashcardStore';

/** What a study session goes through: one set, or every set of a folder. */
export function useStudySource(setId: string | undefined, folderId: string | undefined) {
  const cardSet = useFlashcardStore((state) => state.sets.find((item) => item.id === setId));
  const folder = useFlashcardStore((state) => state.folders.find((item) => item.id === folderId));
  const sets = useFlashcardStore((state) => state.sets);
  const cards = useFlashcardStore((state) => state.cards);
  const selectSourceCards = useCallback(
    (state: { cards: Card[]; sets: CardSet[] }) =>
      folderId !== undefined
        ? folderCards(state.cards, state.sets, folderId)
        : selectSetCards(state, setId ?? ''),
    [setId, folderId]
  );
  const sourceCards = useMemo(
    () => selectSourceCards({ cards, sets }),
    [cards, sets, selectSourceCards]
  );
  /** 렌더링 시점이 아니라 호출 시점의 카드를 순서대로 읽습니다. */
  const readLatestCards = useCallback(
    () => sortCards(selectSourceCards(useFlashcardStore.getState())),
    [selectSourceCards]
  );
  return { cardSet, folder, sourceCards, readLatestCards };
}
