import { CollectionLayoutToggle } from '../common/CollectionLayoutToggle';
import { useCollectionLayout } from '../../hooks/useCollectionLayout';
import { useSetSortPreference } from '../../hooks/useSetSortPreference';
import { indexCards } from '../../store/cardSelectors';
import React, { useState, useMemo, useDeferredValue } from 'react';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { useActiveLibrary } from '../../hooks/useActiveLibrary';
import { SetCard } from './SetCard';
import { EmptyState } from '../common/EmptyState';
import { SortSelect } from '../common/SortSelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Search } from 'lucide-react';
import { RECALL_LEVEL_LABEL, recallTally, setMatchesRecall, tallyRecallBySet, type RecallFilter } from '@flashcards/types';
import { plainText, sortSets } from '@flashcards/shared';
import { useScreenNow } from '../../hooks/useScreenNow';

type StatusFilter = 'all' | 'root' | RecallFilter;

interface AllSetsViewProps {
  onNavigateSet: (setId: string) => void;
  onCreateSet: () => void;
}

/** The mobile set library: search, status chips, sort, then the sets. */
export const AllSetsView: React.FC<AllSetsViewProps> = ({ onNavigateSet, onCreateSet }) => {
  const { collectionClassName } = useCollectionLayout();
  const { sets, folders, cards } = useActiveLibrary();
  const [searchQuery, setSearchQuery] = useState('');
  const deferredQuery = useDeferredValue(searchQuery);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const now = useScreenNow();
  const cardIndex = useMemo(() => indexCards(cards).bySet, [cards]);
  const tallies = useMemo(() => tallyRecallBySet(cards, now), [cards, now]);
  const emptyTally = useMemo(() => recallTally([], now), [now]);
  const [sortBy, handleSortChange] = useSetSortPreference('flashcard_all_sets_sort');
  const clearFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
  };

  const filteredSets = useMemo(() => {
    const folderIds = new Set(folders.map((folder) => folder.id));
    const q = deferredQuery.trim().toLowerCase();
    return sortSets(
      sets.filter((cardSet) => {
        const own = cardIndex.get(cardSet.id) || [];
        if (statusFilter === 'root' && cardSet.folderId && folderIds.has(cardSet.folderId)) return false;
        if ((statusFilter === 'forgetting' || statusFilter === 'fading' || statusFilter === 'remembered') && !setMatchesRecall(own, statusFilter, now)) return false;
        if (!q) return true;
        return (
          cardSet.title.toLowerCase().includes(q) ||
          Boolean(cardSet.description?.toLowerCase().includes(q)) ||
          own.some(
            (card) =>
              plainText(card.termRichText).toLowerCase().includes(q) ||
              plainText(card.definitionRichText).toLowerCase().includes(q)
          )
        );
      }),
      sortBy
    );
  }, [sets, folders, cardIndex, deferredQuery, statusFilter, sortBy, now]);

  return (
    <div className="page-container flex flex-col gap-3">
      <h1 className="page-title hidden lg:block">모든 세트</h1>
      <Input
        value={searchQuery}
        onChange={(event) => setSearchQuery(event.target.value)}
        aria-label="세트 제목, 설명, 카드 내용 검색"
        placeholder="제목이나 카드 내용으로 찾아보세요"
        leftIcon={<Search className="h-[18px] w-[18px]" />}
      />
      <div className="flex items-center justify-between gap-2">
        <div className="no-scrollbar flex min-w-0 shrink items-center gap-1.5 overflow-x-auto">
          {(
            [
              ['all', '전체'],
              ['root', '미분류'],
              ['forgetting', RECALL_LEVEL_LABEL.forgetting],
              ['fading', RECALL_LEVEL_LABEL.fading],
              ['remembered', RECALL_LEVEL_LABEL.remembered],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="filter-chip"
              aria-pressed={statusFilter === value}
              onClick={() => setStatusFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <SortSelect label="학습 세트 정렬 방식" value={sortBy} onChange={handleSortChange} className="w-[150px] shrink-0" />
      </div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <p role="status" className="text-label min-w-0 flex-1 truncate">
          학습 세트 {filteredSets.length}개
        </p>
        <button type="button" onClick={onCreateSet} className="text-action">
          <Plus className="h-4 w-4" />
          새 세트
        </button>
        <CollectionLayoutToggle />
      </div>
      {!filteredSets.length ? (
        <EmptyState
          title={sets.length ? '조건에 맞는 세트가 없어요' : '첫 세트를 만들어 보세요'}
          description={
            sets.length ? '다른 단어로 검색하거나 학습 상태를 바꿔보세요.' : '질문과 답을 카드에 담고, 나만의 속도로 기억해요.'
          }
          action={
            sets.length ? (
              <Button variant="secondary" onClick={clearFilters}>
                검색 및 필터 초기화
              </Button>
            ) : (
              <Button onClick={onCreateSet}>학습 세트 만들기</Button>
            )
          }
        />
      ) : (
        <div className={collectionClassName} aria-busy={searchQuery !== deferredQuery}>
          {filteredSets.map((cardSet) => {
            const own = cardIndex.get(cardSet.id) || [];
            return (
              <SetCard
                key={cardSet.id}
                set={cardSet}
                tally={tallies.get(cardSet.id) ?? emptyTally}
                parentFolderTitle={folders.find((folder) => folder.id === cardSet.folderId)?.title}
                onNavigateSet={onNavigateSet}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
