import { useEffect, useMemo, useRef, useState } from 'react';
import { OFTEN_WRONG_LABEL, TODAY_BUNDLE_LABEL, bundlePool, oftenWrongIds, type AnsweredEarlier, type TodaySource } from '@flashcards/types';
import { wholeBundleIds } from '@flashcards/shared';
import { folderCards, orderedCards } from '../core/content';
import type { Card } from '../core/types';
import { useStore } from '../platform/runtime';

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

/** A quiz's cards: the set's own, every card of the folder's sets, or for today's bundle every card of its sets with only the bundle asked. */
export function useQuizSource(
  setId: string | undefined,
  today: TodaySource | undefined,
  folderId?: string,
  /** Asks only the folder's often-wrong cards. */
  oftenWrong?: boolean,
): QuizSource {
  const { folders, sets, cards: allCards } = useStore();
  const todayKey = today?.ids.join('\n');
  const onlyIds = useMemo(() => (todayKey === undefined ? undefined : todayKey.split('\n').filter(Boolean)), [todayKey]);
  const answeredEarlier = today?.answeredEarlier;
  // The whole bundle: the result lists the cards answered earlier too, and a new round asks them again.
  const bundleIds = useMemo(() => wholeBundleIds(onlyIds, answeredEarlier), [onlyIds, answeredEarlier]);
  const cards = useMemo(
    () => {
      if (bundleIds) return bundlePool(allCards, bundleIds);
      return folderId ? folderCards(allCards, sets, folderId) : orderedCards(allCards, setId ?? '');
    },
    [allCards, sets, setId, folderId, bundleIds],
  );
  // Picked once: answers change what the cards remember, but not which cards this visit asks.
  const [oftenWrongOnly] = useState(() => (oftenWrong && folderId ? oftenWrongIds(cards, Date.now()) : undefined));
  if (today)
    return {
      title: TODAY_BUNDLE_LABEL[today.bundle], cards, onlyIds, answeredEarlier, backLabel: '오늘로 돌아가기',
    };
  const folder = folders.find((item) => item.id === folderId);
  if (folderId && oftenWrongOnly)
    return { title: folder && OFTEN_WRONG_LABEL, cards, onlyIds: oftenWrongOnly, backLabel: '폴더로 돌아가기' };
  if (folderId) return { title: folder?.title, cards, onlyIds, backLabel: '폴더로 돌아가기' };
  return { title: sets.find((item) => item.id === setId)?.title, cards, onlyIds, backLabel: '세트로 돌아가기' };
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
