import React, { useCallback, useState } from 'react';
import { activeLibrary, startTodaySession, type ReviewBundleKind, type TodaySessionIds } from '@flashcards/types';
import { store } from '../platform/runtime';
import { NoticeDialog } from './kit';
import { ListQuiz } from './ListQuiz';
import { Quiz } from './Quiz';
import { useTodayPicks } from './useTodayPicks';

/** Archived folders' cards leave a session that has not started yet. */
const activeCards = () => {
  const { folders, sets, cards } = store.getState();
  return activeLibrary(folders, sets, cards).cards;
};

/**
 * Runs one of today's review bundles on the existing quiz screens: 4지선다 for `choice`, 리스트 고르기 for `list`.
 * The day and card ids are fixed when the screen opens, so a session finished after midnight never marks
 * the new day's bundle done.
 */
export function TodaySession({ bundle, onExit }: { bundle: ReviewBundleKind; onExit: () => void }) {
  const { picks, markDone } = useTodayPicks();
  const [session, setSession] = useState<TodaySessionIds | null>(null);
  if (picks && !session) setSession(startTodaySession(picks, bundle, activeCards()));
  const finish = useCallback(() => {
    if (session) markDone(bundle, session.day);
  }, [bundle, markDone, session]);

  if (!session) return null;
  if (!session.ids.length) return <NoticeDialog title="오늘 볼 카드가 없어요" buttons={[{ text: '오늘로 돌아가기', onPress: onExit }]} />;
  const today = { bundle, ids: session.ids };
  if (bundle === 'list') return <ListQuiz today={today} onExit={onExit} onFinished={finish} />;
  return <Quiz today={today} onExit={onExit} onFinished={finish} />;
}
