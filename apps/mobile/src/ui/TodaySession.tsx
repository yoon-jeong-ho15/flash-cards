import React, { useCallback, useState } from 'react';
import { liveBundleIds, type QuizMode, type TodayBundleKind } from '@flashcards/types';
import { store } from '../platform/runtime';
import { NoticeDialog } from './kit';
import { ListQuiz } from './ListQuiz';
import { Quiz } from './Quiz';
import { Study } from './Study';
import { useTodayPicks } from './useTodayPicks';

/**
 * Runs one of today's bundles on the existing study and quiz screens. The day and card ids are fixed
 * when the screen opens, so a session finished after midnight never marks the new day's bundle done.
 */
export function TodaySession({ bundle, step, mode, onExit, onQuiz }: {
  bundle: TodayBundleKind;
  step: 'study' | 'quiz';
  mode?: QuizMode;
  onExit: () => void;
  onQuiz: () => void;
}) {
  const { picks, markDone } = useTodayPicks();
  const [session, setSession] = useState<{ day: string; ids: string[] } | null>(null);
  if (picks && !session) setSession({ day: picks.day, ids: liveBundleIds(picks, bundle, store.getState().cards) });
  const finish = useCallback(() => {
    if (session) markDone(bundle, session.day);
  }, [bundle, markDone, session]);

  if (!session) return null;
  if (!session.ids.length) return <NoticeDialog title="오늘 볼 카드가 없어요" buttons={[{ text: '오늘로 돌아가기', onPress: onExit }]} />;
  const today = { bundle, ids: session.ids };
  if (step === 'study') return <Study today={today} nextStep={{ label: '4지선다 풀기', onPress: onQuiz }} onExit={onExit} />;
  if (mode === 'list') return <ListQuiz today={today} onExit={onExit} onFinished={finish} />;
  return <Quiz today={today} onExit={onExit} onFinished={finish} />;
}
