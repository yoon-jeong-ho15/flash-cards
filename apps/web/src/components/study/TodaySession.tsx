import React, { lazy, useCallback, useState } from 'react';
import { activeLibrary, startTodaySession, type TodayBundleKind, type TodaySessionIds } from '@flashcards/types';
import { useTodayPicks } from '../../hooks/useTodayPicks';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { EmptyState } from '../common/EmptyState';
import { Button } from '@/components/ui/button';

/** Archived folders' cards leave a session that has not started yet. */
const activeCards = () => {
  const { folders, sets, cards } = useFlashcardStore.getState();
  return activeLibrary(folders, sets, cards).cards;
};

const QuizView = lazy(() => import('./QuizView').then((module) => ({ default: module.QuizView })));
const ListQuizView = lazy(() => import('./ListQuizView').then((module) => ({ default: module.ListQuizView })));

interface TodaySessionProps {
  /** The folder's key in today's picks. */
  group: string;
  bundle: TodayBundleKind;
  onExit: () => void;
}

/**
 * Runs one of a folder's bundles of today on the existing quiz screens: 항목 모두 고르기 for `list`, 4지선다 for the others.
 * The day and card ids are fixed when the screen opens, so a session finished after midnight never marks
 * the new day's bundle done.
 */
export const TodaySession: React.FC<TodaySessionProps> = ({ group, bundle, onExit }) => {
  const { picks, markDone } = useTodayPicks();
  const [session, setSession] = useState<TodaySessionIds | null>(null);
  if (picks && !session) setSession(startTodaySession(picks, group, bundle, activeCards()));
  const finish = useCallback(() => {
    if (session) markDone(group, bundle, session.day);
  }, [group, bundle, markDone, session]);

  if (!session) return null;
  if (!session.ids.length)
    return (
      <div className="page-container">
        <EmptyState title="오늘 볼 카드가 없어요" action={<Button onClick={onExit}>오늘로 돌아가기</Button>} />
      </div>
    );
  const today = { bundle, ids: session.ids, answeredEarlier: session.answeredEarlier };
  if (bundle === 'list') return <ListQuizView today={today} onExit={onExit} onFinished={finish} />;
  return <QuizView today={today} onExit={onExit} onFinished={finish} />;
};
