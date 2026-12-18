import { useEffect, useMemo, useRef } from 'react';
import { TODAY_BUNDLE_LABEL, bundlePool, type TodayBundleKind } from '@flashcards/types';
import { folderCards, orderedCards } from '../core/content';
import { useStore } from '../platform/runtime';

/** Where a quiz screen takes its cards from: today's bundle (asked cards in picked order). */
export interface TodaySource {
  bundle: TodayBundleKind;
  ids: string[];
}

/** A quiz's cards: the set's own, every card of the folder's sets, or for today's bundle every card of its sets with only the bundle asked. */
export function useQuizSource(setId: string | undefined, today: TodaySource | undefined, folderId?: string) {
  const { folders, sets, cards } = useStore();
  const todayKey = today?.ids.join('\n');
  const onlyIds = useMemo(() => (todayKey === undefined ? undefined : todayKey.split('\n').filter(Boolean)), [todayKey]);
  const own = useMemo(
    () => {
      if (onlyIds) return bundlePool(cards, onlyIds);
      return folderId ? folderCards(cards, sets, folderId) : orderedCards(cards, setId ?? '');
    },
    [cards, sets, setId, folderId, onlyIds],
  );
  if (today) return { title: TODAY_BUNDLE_LABEL[today.bundle], own, onlyIds, backLabel: '오늘로 돌아가기' };
  if (folderId) return { title: folders.find((item) => item.id === folderId)?.title, own, onlyIds, backLabel: '폴더로 돌아가기' };
  return { title: sets.find((item) => item.id === setId)?.title, own, onlyIds, backLabel: '세트로 돌아가기' };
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
