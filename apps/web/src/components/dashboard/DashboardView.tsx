import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import type { ViewMode } from '@flashcards/types';
import { sortSets, travelSample } from '@flashcards/shared';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { useActiveLibrary } from '../../hooks/useActiveLibrary';
import { Button } from '@/components/ui/button';
import { showAlert } from '../../lib/dialog';
import { TodayBundles } from './TodayBundles';

interface DashboardViewProps {
  onCreateSet: () => void;
  onNavigateSet: (id: string) => void;
  /** Opens one of today's bundles. */
  onStartToday: (view: ViewMode) => void;
  /** Opens the screen that holds the exam date. */
  onOpenExamSettings: () => void;
}

/** The "today" tab: today's reviews and new cards, or the first step while there are no cards. */
export const DashboardView: React.FC<DashboardViewProps> = ({
  onCreateSet,
  onNavigateSet,
  onStartToday,
  onOpenExamSettings,
}) => {
  const { sets, cards } = useActiveLibrary();
  const user = useFlashcardStore((state) => state.user);
  const addSet = useFlashcardStore((state) => state.addSet);
  const [creatingSample, setCreatingSample] = useState(false);
  const today = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());

  const createSample = async () => {
    setCreatingSample(true);
    try {
      const id = await addSet(
        { title: travelSample.title, description: travelSample.description },
        travelSample.cards
      );
      onNavigateSet(id);
    } catch {
      void showAlert('샘플을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.', { title: '샘플을 만들지 못했어요' });
    } finally {
      setCreatingSample(false);
    }
  };

  return (
    <div className="page-container flex min-h-[calc(100dvh-152px-env(safe-area-inset-bottom))] flex-col gap-3 sm:gap-5 lg:min-h-[calc(100dvh-104px)]">
      <div className="flex flex-col gap-1 pt-2">
        <p className="text-[13px] font-medium text-muted-foreground">
          {user?.displayName ? `${user.displayName}님 · ${today}` : today}
        </p>
        <h1 className="page-title">오늘의 학습</h1>
      </div>

      {cards.length > 0 ? (
        <TodayBundles onStart={onStartToday} onOpenExamSettings={onOpenExamSettings} />
      ) : (
        <section className="surface flex flex-col gap-3.5 p-5">
          <div className="flex flex-col gap-1">
            <h2 className="text-h2">{sets.length ? '카드를 채우면 바로 학습할 수 있어요' : '첫 세트를 만들어 볼까요?'}</h2>
            <p className="text-[13px] leading-5 text-muted-foreground">
              {sets.length ? '질문과 답을 입력해 세트를 완성해 보세요.' : '여행 영어 6장으로 가볍게 사용법을 익힐 수도 있어요.'}
            </p>
          </div>
          {sets.length ? (
            <Button onClick={() => onNavigateSet(sortSets(sets, 'date-desc')[0].id)}>세트 열기</Button>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <Button onClick={createSample} isLoading={creatingSample}>샘플 세트로 시작하기</Button>
              <Button variant="secondary" onClick={onCreateSet} leftIcon={<Plus className="h-[18px] w-[18px]" />}>
                새 세트 만들기
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
