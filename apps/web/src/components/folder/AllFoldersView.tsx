import { CollectionLayoutToggle } from '../common/CollectionLayoutToggle';
import { useCollectionLayout } from '../../hooks/useCollectionLayout';
import { useSetSortPreference } from '../../hooks/useSetSortPreference';
import { indexCards } from '../../store/cardSelectors';
import { recallTally, tallyRecallBySet } from '@flashcards/types';
import React, { useMemo } from 'react';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { useActiveLibrary } from '../../hooks/useActiveLibrary';
import { FolderCard } from './FolderCard';
import { SetCard } from '../set/SetCard';
import { EmptyState } from '../common/EmptyState';
import { SortSelect } from '../common/SortSelect';
import { Button } from '@/components/ui/button';
import { ChevronRight, Plus } from 'lucide-react';
import { sortSets } from '@flashcards/shared';
import { useScreenNow } from '../../hooks/useScreenNow';

interface AllFoldersViewProps {
  onNavigateFolder: (folderId: string) => void;
  onNavigateSet: (setId: string) => void;
  onCreateFolder: () => void;
  onCreateSet: () => void;
  onNavigateAllSets: () => void;
}

/** The library tab from the mobile app: folders first, then the sets that aren't in a folder. */
export const AllFoldersView: React.FC<AllFoldersViewProps> = ({
  onNavigateFolder,
  onNavigateSet,
  onCreateFolder,
  onCreateSet,
  onNavigateAllSets,
}) => {
  const { folders, sets, cards } = useActiveLibrary();
  const { collectionClassName } = useCollectionLayout();
  const [folderSort, setFolderSort] = useSetSortPreference('flashcard_folder_sort');
  const [setSort] = useSetSortPreference('flashcard_all_sets_sort');
  const now = useScreenNow();
  const cardIndex = useMemo(() => indexCards(cards).bySet, [cards]);
  const tallies = useMemo(() => tallyRecallBySet(cards, now), [cards, now]);
  const emptyTally = useMemo(() => recallTally([], now), [now]);
  const sortedFolders = useMemo(() => sortSets(folders, folderSort), [folders, folderSort]);
  const unfiledSets = useMemo(() => {
    const folderIds = new Set(folders.map((folder) => folder.id));
    return sortSets(
      sets.filter((cardSet) => !cardSet.folderId || !folderIds.has(cardSet.folderId)),
      setSort
    );
  }, [folders, sets, setSort]);

  return (
    <div className="page-container flex flex-col gap-3">
      <h1 className="page-title hidden lg:block">라이브러리</h1>
      <div className="flex items-center gap-2">
        <SortSelect label="폴더 정렬" value={folderSort} onChange={setFolderSort} className="flex-1 sm:max-w-56 sm:flex-none" />
        <Button onClick={onCreateFolder} leftIcon={<Plus className="h-[18px] w-[18px]" />} className="sm:ml-auto">
          새 폴더
        </Button>
      </div>
      <button
        type="button"
        onClick={onNavigateAllSets}
        className="surface surface-interactive flex min-h-14 items-center gap-3 px-4 text-left"
      >
        <span className="flex-1">
          <span className="block text-[15px] font-bold">모든 세트</span>
          <span className="text-caption">세트 {sets.length}개를 한곳에서 찾고 거르기</span>
        </span>
        <ChevronRight className="h-[18px] w-[18px] text-icon" />
      </button>
      <div className="mt-2 flex items-center justify-between gap-2">
        <p role="status" className="text-label">폴더 {sortedFolders.length}개</p>
        <CollectionLayoutToggle />
      </div>
      {!sortedFolders.length && !unfiledSets.length ? (
        <EmptyState title="아직 학습 자료가 없어요" description="새로운 학습 자료를 추가해 보세요." />
      ) : (
        sortedFolders.length > 0 && (
          <div className={collectionClassName}>
            {sortedFolders.map((folder) => (
              <FolderCard
                key={folder.id}
                folder={folder}
                setsCount={sets.filter((cardSet) => cardSet.folderId === folder.id).length}
                onClick={() => onNavigateFolder(folder.id)}
              />
            ))}
          </div>
        )
      )}
      <div className="mt-3 flex items-center justify-between gap-2">
        <h2 className="text-h2 min-w-0 flex-1 truncate">미분류 세트 {unfiledSets.length}개</h2>
        <button type="button" onClick={onCreateSet} aria-label="새 미분류 세트 만들기" className="text-action">
          <Plus className="h-4 w-4" />
          새 세트
        </button>
      </div>
      {unfiledSets.length > 0 && (
        <div className={collectionClassName}>
          {unfiledSets.map((cardSet) => {
            const own = cardIndex.get(cardSet.id) || [];
            return (
              <SetCard
                key={cardSet.id}
                set={cardSet}
                tally={tallies.get(cardSet.id) ?? emptyTally}
                showFolderBadge={false}
                onNavigateSet={onNavigateSet}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
