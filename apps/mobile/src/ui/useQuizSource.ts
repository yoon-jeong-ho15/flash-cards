import { useEffect, useMemo, useRef } from 'react';
import { REVIEW_BUNDLE_LABEL, bundlePool, type ReviewBundleKind } from '@flashcards/types';
import { orderedCards } from '../core/content';
import { useStore } from '../platform/runtime';

/** Where a quiz screen takes its cards from: today's review bundle (asked cards in picked order). */
export interface TodaySource {
  bundle: ReviewBundleKind;
  ids: string[];
}

/** A quiz's cards: the set's own, or for today's bundle every card of its sets with only the bundle asked. */
export function useQuizSource(setId: string | undefined, today: TodaySource | undefined) {
  const { sets, cards } = useStore();
  const todayKey = today?.ids.join('\n');
  const onlyIds = useMemo(() => (todayKey === undefined ? undefined : todayKey.split('\n').filter(Boolean)), [todayKey]);
  const own = useMemo(
    () => (onlyIds ? bundlePool(cards, onlyIds) : orderedCards(cards, setId ?? '')),
    [cards, setId, onlyIds],
  );
  const title = today ? REVIEW_BUNDLE_LABEL[today.bundle] : sets.find((item) => item.id === setId)?.title;
  return { title, own, onlyIds, backLabel: today ? '오늘로 돌아가기' : '세트로 돌아가기' };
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
