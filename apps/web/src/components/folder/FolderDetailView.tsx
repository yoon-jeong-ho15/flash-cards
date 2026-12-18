import { CollectionLayoutToggle } from '../common/CollectionLayoutToggle';
import { useCollectionLayout } from '../../hooks/useCollectionLayout';
import { useSetSortPreference } from '../../hooks/useSetSortPreference';
import { indexCards, selectFolderCards } from '../../store/cardSelectors';
import React, { useState, useMemo } from 'react';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { FolderModal } from './FolderModal';
import { SetCard } from '../set/SetCard';
import { EmptyState } from '../common/EmptyState';
import { Button } from '@/components/ui/button';
import { ConfirmModal } from '../common/ConfirmModal';
import { ActionMenu } from '../common/ActionMenu';
import { SortSelect } from '../common/SortSelect';
import { Input } from '@/components/ui/input';
import { plainText, sortSets } from '@flashcards/shared';
import { Archive, ArchiveRestore, Edit3, Folder, ListChecks, Play, Plus, Search, Trash2 } from 'lucide-react';
import { showConfirm } from '../../lib/dialog';
import { QuizModeModal } from '../study/QuizModeModal';
import { cardListItems, quizFrontKey } from '../../utils/search';
import { RECALL_LEVEL_LABEL, canBuildListQuiz, canBuildQuiz, recallTally, setMatchesRecall, tallyRecallBySet, type QuizMode, type RecallFilter } from '@flashcards/types';
import { useScreenNow } from '../../hooks/useScreenNow';

interface FolderDetailViewProps {
  folderId: string;
  onNavigateSet: (setId: string) => void;
  onStartFolderStudy: (folderId: string) => void;
  onStartFolderQuiz: (folderId: string, mode: QuizMode) => void;
  onCreateSetInFolder: (folderId: string) => void;
  onBack: () => void;
}

export const FolderDetailView: React.FC<FolderDetailViewProps> = ({
  folderId,
  onNavigateSet,
  onStartFolderStudy,
  onStartFolderQuiz,
  onCreateSetInFolder,
  onBack,
}) => {
  const { collectionClassName } = useCollectionLayout();
  const folders = useFlashcardStore((state) => state.folders);
  const sets = useFlashcardStore((state) => state.sets);
  const cards = useFlashcardStore((state) => state.cards);
  const deleteFolder = useFlashcardStore((state) => state.deleteFolder);
  const setFolderArchived = useFlashcardStore((state) => state.setFolderArchived);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RecallFilter>('all');
  const now = useScreenNow();
  const cardIndex = useMemo(() => indexCards(cards).bySet, [cards]);
  const tallies = useMemo(() => tallyRecallBySet(cards, now), [cards, now]);
  const emptyTally = useMemo(() => recallTally([], now), [now]);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const folder = useMemo(() => folders.find((f) => f.id === folderId), [folders, folderId]);
  const folderSets = useMemo(
    () => sets.filter((s) => s.folderId === folderId),
    [sets, folderId]
  );
  const folderCards = useMemo(() => selectFolderCards({ sets, cards }, folderId), [sets, cards, folderId]);
  const folderCardsCount = folderCards.length;
  const quizModes = useMemo<Record<QuizMode, boolean>>(
    () => ({ choice: canBuildQuiz(folderCards, quizFrontKey), list: canBuildListQuiz(folderCards, cardListItems) }),
    [folderCards]
  );
  const [choosingQuiz, setChoosingQuiz] = useState(false);

  const [sortBy, handleSortChange] = useSetSortPreference('flashcard_folder_set_sort');

  const sortedSets = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('ko-KR');
    const list = folderSets.filter((cardSet) => {
      const own = cardIndex.get(cardSet.id) || [];
      if (statusFilter !== 'all' && !setMatchesRecall(own, statusFilter, now)) return false;
      return (
        !q ||
        `${cardSet.title} ${cardSet.description || ''}`.toLocaleLowerCase('ko-KR').includes(q) ||
        (cardIndex.get(cardSet.id) || []).some((card) =>
          plainText(`${card.termRichText} ${card.definitionRichText}`)
            .toLocaleLowerCase('ko-KR')
            .includes(q)
        )
      );
    });
    return sortSets(list, sortBy);
  }, [folderSets, sortBy, query, cardIndex, statusFilter, now]);

  if (!folder) {
    return (
      <div className="page-container">
        <EmptyState
          title="폴더를 찾을 수 없어요"
          description="다른 기기에서 삭제되었을 수 있습니다."
          action={<Button onClick={onBack}>돌아가기</Button>}
        />
      </div>
    );
  }

  const handleArchive = async () => {
    if (folder.archivedAt) {
      try { await setFolderArchived(folder.id, false); } catch { /* The global storage alert reports the failure. */ }
      return;
    }
    const confirmed = await showConfirm(
      '폴더와 안의 세트가 라이브러리와 오늘의 학습에서 사라져요. 자료는 그대로 남고, 마이페이지에서 언제든 되살릴 수 있어요.',
      { title: `'${folder.title}' 폴더를 아카이브할까요?`, confirmText: '아카이브' }
    );
    if (!confirmed) return;
    try { await setFolderArchived(folder.id, true); } catch { return; }
    onBack();
  };

  const handleDelete = async () => {
    try { await deleteFolder(folder.id, false); } catch { return; }
    setShowDeleteConfirm(false);
    onBack();
  };

  return (
    <div className="page-container flex flex-col gap-3">
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="text-label flex items-center gap-2">
            <Folder className="h-5 w-5 text-icon" />
            내 폴더
          </p>
          <h1 className="page-title break-words">{folder.title}</h1>
          {folder.description && (
            <p className="text-[13px] leading-5 text-muted-foreground">{folder.description}</p>
          )}
          <p className="text-caption">
            학습 세트 {folderSets.length}개 · 전체 카드 {folderCardsCount}장
          </p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => onStartFolderStudy(folder.id)}
              disabled={!folderCardsCount}
              leftIcon={<Play className="h-[18px] w-[18px]" />}
            >
              폴더 전체 학습
            </Button>
            <Button
              variant="secondary"
              onClick={() => setChoosingQuiz(true)}
              disabled={!quizModes.choice && !quizModes.list}
              leftIcon={<ListChecks className="h-[18px] w-[18px]" />}
            >
              폴더 전체 테스트
            </Button>
          </div>
        </div>
        <ActionMenu
          label="폴더 관리"
          actions={[
            {
              label: '폴더 수정',
              icon: <Edit3 className="h-4 w-4" />,
              onSelect: () => setShowEditModal(true),
            },
            {
              label: folder.archivedAt ? '아카이브 해제' : '폴더 아카이브',
              icon: folder.archivedAt ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />,
              onSelect: () => void handleArchive(),
            },
            {
              label: '폴더 삭제',
              icon: <Trash2 className="h-4 w-4" />,
              onSelect: () => setShowDeleteConfirm(true),
              destructive: true,
            },
          ]}
        />
      </div>
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="폴더 안 세트와 카드 검색"
        placeholder="제목이나 카드 내용으로 찾아보세요"
        leftIcon={<Search className="h-[18px] w-[18px]" />}
      />
      <div className="flex items-center justify-between gap-2">
        <div className="no-scrollbar flex min-w-0 shrink items-center gap-1.5 overflow-x-auto">
          {(
            [
              ['all', '전체'],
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
          학습 세트 {sortedSets.length}개
        </p>
        <button type="button" onClick={() => onCreateSetInFolder(folder.id)} className="text-action">
          <Plus className="h-4 w-4" />
          새 세트
        </button>
        <CollectionLayoutToggle />
      </div>
      {!sortedSets.length ? (
        <EmptyState
          title={query || statusFilter !== 'all' ? '조건에 맞는 세트가 없어요' : '폴더에 첫 세트를 추가해 보세요'}
          description={
            query || statusFilter !== 'all' ? '다른 검색어나 학습 상태로 찾아보세요.' : '관련된 질문과 답을 한곳에 모아보세요.'
          }
          action={
            query || statusFilter !== 'all' ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setQuery('');
                  setStatusFilter('all');
                }}
              >
                검색 및 필터 초기화
              </Button>
            ) : (
              <Button onClick={() => onCreateSetInFolder(folder.id)}>학습 세트 만들기</Button>
            )
          }
        />
      ) : (
        <div className={collectionClassName}>
          {sortedSets.map((cardSet) => {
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
      {choosingQuiz && (
        <QuizModeModal
          title={`${folder.title} · 카드 ${folderCardsCount}장`}
          available={quizModes}
          onClose={() => setChoosingQuiz(false)}
          onChoose={(mode) => {
            setChoosingQuiz(false);
            onStartFolderQuiz(folder.id, mode);
          }}
        />
      )}
      {showEditModal && (
        <FolderModal folderId={folder.id} onClose={() => setShowEditModal(false)} />
      )}
      <ConfirmModal
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={handleDelete}
        title="폴더 삭제"
        message={`'${folder.title}' 폴더를 삭제할까요? 안의 학습 세트와 카드는 미분류로 이동하며 유지됩니다.`}
        confirmText="폴더 삭제"
        isDanger
      />
    </div>
  );
};
