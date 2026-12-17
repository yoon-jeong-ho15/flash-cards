import React, { lazy, useCallback, useState } from 'react';
import { liveBundleIds, type QuizMode, type TodayBundleKind } from '@flashcards/types';
import { useTodayPicks } from '../../hooks/useTodayPicks';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { EmptyState } from '../common/EmptyState';
import { Button } from '@/components/ui/button';

const StudyView = lazy(() => import('./StudyView').then((module) => ({ default: module.StudyView })));
const QuizView = lazy(() => import('./QuizView').then((module) => ({ default: module.QuizView })));
const ListQuizView = lazy(() => import('./ListQuizView').then((module) => ({ default: module.ListQuizView })));

interface TodaySessionProps {
  bundle: TodayBundleKind;
  step: 'study' | 'quiz';
  mode?: QuizMode;
  onExit: () => void;
  onQuiz: () => void;
  onEditSet: (setId: string) => void;
}

/**
 * Runs one of today's bundles on the existing study and quiz screens. The day and card ids are fixed
 * when the screen opens, so a session finished after midnight never marks the new day's bundle done.
 */
export const TodaySession: React.FC<TodaySessionProps> = ({ bundle, step, mode, onExit, onQuiz, onEditSet }) => {
  const { picks, markDone } = useTodayPicks();
  const [session, setSession] = useState<{ day: string; ids: string[] } | null>(null);
  if (picks && !session) {
    setSession({ day: picks.day, ids: liveBundleIds(picks, bundle, useFlashcardStore.getState().cards) });
  }
  const finish = useCallback(() => {
    if (session) markDone(bundle, session.day);
  }, [bundle, markDone, session]);

  if (!session) return null;
  if (!session.ids.length)
    return (
      <div className="page-container">
        <EmptyState title="오늘 볼 카드가 없어요" action={<Button onClick={onExit}>오늘로 돌아가기</Button>} />
      </div>
    );
  const today = { bundle, ids: session.ids };
  if (step === 'study')
    return <StudyView today={today} nextStep={{ label: '4지선다 풀기', onClick: onQuiz }} onExit={onExit} onEditSet={onEditSet} />;
  if (mode === 'list') return <ListQuizView today={today} onExit={onExit} onFinished={finish} />;
  return <QuizView today={today} onExit={onExit} onFinished={finish} />;
};
