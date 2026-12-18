import React, { useMemo, useState } from 'react';
import { EMPTY_RECALL_TALLY, RECALL_LEVEL_LABEL, recallSummary, recallTally, tallyRecallBySet, type RecallTally } from '@flashcards/types';
import { Play, Plus, RotateCcw } from 'lucide-react';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { useActiveLibrary } from '../../hooks/useActiveLibrary';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { SetCover } from '../common/Cover';
import { sortSets, travelSample } from '@flashcards/shared';
import type { CardSet } from '../../types';
import { showAlert } from '../../lib/dialog';
import { tallyClasses } from '../common/FamiliarityBadge';
import { TodayBundles } from './TodayBundles';
import type { ViewMode } from '@flashcards/types';
import { useScreenNow } from '../../hooks/useScreenNow';

interface DashboardViewProps {
  lastStudiedSetId: string | null;
  onCreateSet: () => void;
  onCreateFolder: () => void;
  onNavigateSet: (id: string) => void;
  onNavigateAllSets: () => void;
  onStartStudy: (id: string) => void;
  onNavigateFolder?: (id: string) => void;
  onNavigateAllFolders?: () => void;
  /** Opens one of today's bundles. */
  onStartToday: (view: ViewMode) => void;
}

/** Picks the set to continue: the last studied one, else the newest set with cards left to learn. */
function continueSet(sets: CardSet[], tallies: Map<string, RecallTally>, lastStudiedSetId: string | null) {
  const has = (set: CardSet) => (tallies.get(set.id)?.total ?? 0) > 0;
  const left = (set: CardSet) => {
    const tally = tallies.get(set.id);
    return tally ? tally.total - tally.remembered : 0;
  };
  const recent = sortSets(sets, 'date-desc');
  const last = sets.find((set) => set.id === lastStudiedSetId && has(set));
  return { set: last ?? recent.find((set) => left(set) > 0) ?? recent.find(has), resumed: Boolean(last) };
}

/** The "today" tab from the mobile app: one clear next step, recent sets and overall progress. */
export const DashboardView: React.FC<DashboardViewProps> = ({
  lastStudiedSetId,
  onCreateSet,
  onNavigateSet,
  onNavigateAllSets,
  onStartStudy,
  onStartToday,
}) => {
  const { sets, cards } = useActiveLibrary();
  const user = useFlashcardStore((state) => state.user);
  const addSet = useFlashcardStore((state) => state.addSet);
  const [creatingSample, setCreatingSample] = useState(false);
  const now = useScreenNow();
  const tallies = useMemo(() => tallyRecallBySet(cards, now), [cards, now]);
  const recentSets = useMemo(() => sortSets(sets, 'date-desc'), [sets]);
  const { set: current, resumed } = continueSet(sets, tallies, lastStudiedSetId);
  const overall = recallTally(cards, now);
  const overallPercent = overall.average === undefined ? 0 : Math.round(overall.average);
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

  const hero = (() => {
    if (!current) return null;
    const tally = tallies.get(current.id)!;
    const left = tally.total - tally.remembered;
    const percent = tally.average === undefined ? 0 : Math.round(tally.average);
    return (
      <section aria-label="이어서 학습" className="flex flex-col gap-[18px] rounded-sheet bg-hero p-[22px] text-hero-foreground">
        <button
          type="button"
          onClick={() => onNavigateSet(current.id)}
          aria-label={`${current.title} 세트 열기`}
          className="flex items-start gap-3 text-left"
        >
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="text-xs font-semibold text-hero-muted">{resumed ? '이어서 학습' : '오늘 시작해 볼 세트'}</span>
            <span className="line-clamp-2 text-[21px] font-bold leading-7 tracking-[-0.4px]">{current.title}</span>
            <span className="text-[13px] text-hero-muted">
              {left ? `${tally.total}장 중 ${left}장 남았어요` : `${tally.total}장 모두 잘 기억해요`}
            </span>
          </span>
          <SetCover id={current.id} title={current.title} className="h-[52px] w-[52px] rounded-2xl" />
        </button>
        <div
          role="progressbar"
          aria-label="세트 기억 확률"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-1.5 overflow-hidden rounded-full bg-hero-track"
        >
          <div className="h-full rounded-full bg-hero-bar" style={{ width: `${percent}%` }} />
        </div>
        <button
          type="button"
          onClick={() => onStartStudy(current.id)}
          className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-hero-foreground text-base font-bold text-hero transition-opacity hover:opacity-90 active:scale-[0.98]"
        >
          {left ? <Play className="h-[18px] w-[18px]" /> : <RotateCcw className="h-[18px] w-[18px]" />}
          {left ? '계속하기' : '다시 복습하기'}
        </button>
      </section>
    );
  })();

  return (
    <div className="page-container flex flex-col gap-6">
      <div className="flex flex-col gap-1 pt-2">
        <p className="text-[13px] font-medium text-muted-foreground">
          {user?.displayName ? `${user.displayName}님 · ${today}` : today}
        </p>
        <h1 className="page-title">오늘의 학습</h1>
      </div>

      <TodayBundles onStart={onStartToday} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        {hero ?? (
          <section className="surface flex flex-col gap-3.5 p-5">
            <div className="flex flex-col gap-1">
              <h2 className="text-h2">{sets.length ? '카드를 채우면 바로 학습할 수 있어요' : '첫 세트를 만들어 볼까요?'}</h2>
              <p className="text-[13px] leading-5 text-muted-foreground">
                {sets.length ? '질문과 답을 입력해 세트를 완성해 보세요.' : '여행 영어 6장으로 가볍게 사용법을 익힐 수도 있어요.'}
              </p>
            </div>
            {sets.length ? (
              <Button onClick={() => onNavigateSet(recentSets[0].id)}>세트 열기</Button>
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

        {cards.length > 0 && (
          <section aria-label="평균 기억 확률" className="surface flex flex-col gap-3 p-4 lg:h-full lg:justify-center lg:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <span className="text-[13px] leading-5 text-muted-foreground">평균 기억 확률</span>
                <span className="text-xl font-bold tracking-[-0.3px]">
                  {overall.remembered} / {cards.length}장 {RECALL_LEVEL_LABEL.remembered}
                </span>
              </div>
              <span className={`text-h2 ${tallyClasses(overall).text}`}>
                {overall.average === undefined ? `${RECALL_LEVEL_LABEL.new} ${overall.newCount}장` : `${overallPercent}%`}
              </span>
            </div>
            <Progress value={overallPercent} indicatorClassName={tallyClasses(overall).bar} aria-label="평균 기억 확률" />
            <span className="text-caption">
              세트 {sets.length}개{overall.average !== undefined && overall.newCount > 0 ? ` · ${RECALL_LEVEL_LABEL.new} ${overall.newCount}장` : ''}
            </span>
          </section>
        )}
      </div>

      {recentSets.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-h2">최근 세트</h2>
            <button type="button" onClick={onNavigateAllSets} className="text-action">
              전체 보기
            </button>
          </div>
          <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-[repeat(auto-fill,minmax(148px,1fr))] lg:overflow-visible lg:px-0">
            {recentSets.slice(0, 8).map((set) => {
              const tally = tallies.get(set.id) ?? EMPTY_RECALL_TALLY;
              const summary = recallSummary(tally);
              return (
                <button
                  key={set.id}
                  type="button"
                  onClick={() => onNavigateSet(set.id)}
                  aria-label={`${set.title}, 카드 ${tally.total}장${summary ? `, ${summary}` : ''}`}
                  className="group flex w-[148px] shrink-0 flex-col gap-1.5 text-left lg:w-auto"
                >
                  <SetCover
                    id={set.id}
                    title={set.title}
                    className="mb-0.5 h-[100px] w-full items-end justify-start rounded-[20px] p-3.5 text-[22px] transition-transform group-hover:-translate-y-0.5 group-active:scale-[0.97]"
                  />
                  <span className="line-clamp-2 text-sm font-semibold leading-5">{set.title}</span>
                  <span className="text-caption">
                    {tally.total}장{summary && <> · <span className={tallyClasses(tally).text}>{summary}</span></>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {!user && (
        <p className="text-caption text-center">
          게스트 자료는 이 브라우저에 저장돼요. Google 계정을 연결하면 어느 기기에서나 이어서 학습할 수 있어요.
        </p>
      )}
    </div>
  );
};
