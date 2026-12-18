import { CollectionLayoutToggle } from '../common/CollectionLayoutToggle';
import { useCollectionLayout } from '../../hooks/useCollectionLayout';
import {
  RECALL_LEVEL_LABEL,
  canStudyNotRememberedOnly,
  cardMatchesRecall,
  notRememberedCount,
  recallSummary,
  recallTally,
  type RecallFilter,
} from '@flashcards/types';
import React, { useState, useMemo, useDeferredValue, useEffect } from 'react';
import { selectSetCards } from '../../store/cardSelectors';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { SetCardPreviewItem } from './SetCardPreviewItem';
import { MoveSetModal } from './MoveSetModal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState } from '../common/EmptyState';
import { ConfirmModal } from '../common/ConfirmModal';
import { ActionMenu } from '../common/ActionMenu';
import { StudyOrderModal } from '../study/StudyOrderModal';
import { QuizModeModal } from '../study/QuizModeModal';
import { cardListItems, quizFrontKey } from '../../utils/search';
import { plainText } from '@flashcards/shared';
import {
  ChevronRight,
  Folder,
  FolderInput,
  ListChecks,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { coverColor } from '@/lib/learning';
import { canBuildListQuiz, canBuildQuiz, type QuizMode } from '../../types';
import { useScreenNow } from '../../hooks/useScreenNow';

interface SetDetailViewProps {
  setId: string;
  /** Opened from a search result: scroll to this card and briefly highlight it. */
  focusCardId?: string;
  onStartStudy: (id: string, shuffle: boolean, notRememberedOnly: boolean) => void;
  /** A test: 'choice' shows the back and picks the front among four; 'list' shows the front and picks its back's items. */
  onStartQuiz: (id: string, mode: QuizMode) => void;
  onEditSet: (id: string, focusCardId?: string) => void;
  onNavigateFolder: (id: string) => void;
  onBack: () => void;
}
export const SetDetailView: React.FC<SetDetailViewProps> = ({
  setId,
  focusCardId,
  onStartStudy,
  onStartQuiz,
  onEditSet,
  onNavigateFolder,
  onBack,
}) => {
  const { layout, collectionClassName } = useCollectionLayout();
  const sets = useFlashcardStore((state) => state.sets);
  const folders = useFlashcardStore((state) => state.folders);
  const deleteSet = useFlashcardStore((state) => state.deleteSet);
  const resetSetProgress = useFlashcardStore((state) => state.resetSetProgress);
  const setCards = useFlashcardStore((state) => selectSetCards(state, setId));
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [moving, setMoving] = useState(false);
  const [choosingOrder, setChoosingOrder] = useState(false);
  const [choosingQuiz, setChoosingQuiz] = useState(false);
  const [notRememberedOnly, setNotRememberedOnly] = useState(true);
  const [cardFilter, setCardFilter] = useState<'all' | RecallFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const query = useDeferredValue(searchQuery);
  const cardSet = sets.find((item) => item.id === setId);
  const folder = folders.find((item) => item.id === cardSet?.folderId);
  const now = useScreenNow();
  const recall = recallTally(setCards, now);
  const averagePercent = recall.average === undefined ? 0 : Math.round(recall.average);
  const summary = recallSummary(recall);
  const filteredCards = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('ko-KR');
    return setCards.filter(
      (card) =>
        (cardFilter === 'all' || cardMatchesRecall(card, cardFilter, now)) &&
        (!q ||
          plainText(`${card.termRichText} ${card.definitionRichText}`)
            .toLocaleLowerCase('ko-KR')
            .includes(q))
    );
  }, [setCards, query, cardFilter, now]);
  const indices = useMemo(
    () => new Map(setCards.map((card, index) => [card.id, index])),
    [setCards]
  );
  const quizModes = useMemo<Record<QuizMode, boolean>>(
    () => ({ choice: canBuildQuiz(setCards, quizFrontKey), list: canBuildListQuiz(setCards, cardListItems) }),
    [setCards]
  );
  const [highlightId, setHighlightId] = useState(focusCardId);
  const hasCards = setCards.length > 0;
  useEffect(() => {
    if (!focusCardId || !hasCards) return;
    // Only on arrival; later edits to the list must not yank the scroll position.
    document
      .querySelector(`[data-card-id="${CSS.escape(focusCardId)}"]`)
      ?.scrollIntoView({ block: 'center', behavior: 'instant' });
    const fade = setTimeout(() => setHighlightId(undefined), 2200);
    return () => clearTimeout(fade);
  }, [focusCardId, hasCards]);
  if (!cardSet)
    return (
      <div className="page-container">
        <EmptyState
          title="학습 세트를 찾을 수 없어요"
          description="다른 기기에서 삭제되었을 수 있어요."
          action={<Button onClick={onBack}>홈으로 돌아가기</Button>}
        />
      </div>
    );
  const back = () => (folder ? onNavigateFolder(folder.id) : onBack());
  const canFilter = canStudyNotRememberedOnly(setCards, now);
  const onlyNotRemembered = notRememberedOnly && canFilter;
  const studyCount = onlyNotRemembered ? notRememberedCount(setCards, now) : setCards.length;
  const start = () => setChoosingOrder(true);
  const startLabel = setCards.length ? `${studyCount}장 학습 시작` : '학습 시작';
  const canQuiz = quizModes.choice || quizModes.list;
  const quizTitle = canQuiz ? '4지선다 또는 항목 모두 고르기 테스트' : '테스트를 만들 카드가 부족해요';
  return (
    <div className="page-container flex flex-col gap-3 pb-0">
      <section
        style={{ backgroundColor: coverColor(cardSet.id) }}
        className="-mx-4 -mt-4 mb-2 flex flex-col gap-4 rounded-b-[32px] px-5 pb-6 pt-1 sm:mx-0 sm:mt-0 sm:rounded-sheet sm:p-6"
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={!folder}
            onClick={() => folder && onNavigateFolder(folder.id)}
            aria-label={folder ? `${folder.title} 폴더로 이동` : '미분류 학습 세트'}
            className="flex min-h-11 min-w-0 items-center gap-1.5 text-xs font-semibold disabled:cursor-default"
          >
            <Folder className="h-[15px] w-[15px]" />
            <span className="truncate">{folder?.title || '미분류'}</span>
            {folder && <ChevronRight className="h-3.5 w-3.5" />}
          </button>
          <div className="-mr-2 flex items-center gap-1">
            <button
              type="button"
              onClick={() => onEditSet(cardSet.id)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-card/60 px-3.5 text-[13px] font-semibold transition-colors hover:bg-card"
            >
              <Pencil className="h-3.5 w-3.5" />
              편집
            </button>
            <ActionMenu
              label="학습 세트 관리"
              actions={[
                { label: '폴더 이동', icon: <FolderInput />, onSelect: () => setMoving(true) },
                { label: '진행도 초기화', icon: <RotateCcw />, onSelect: () => setShowResetConfirm(true) },
                { label: '세트 삭제', icon: <Trash2 />, onSelect: () => setShowDeleteConfirm(true), destructive: true },
              ]}
            />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <h1 className="break-words text-[26px] font-bold leading-[34px] tracking-[-0.6px]">{cardSet.title}</h1>
          {cardSet.description && <p className="max-w-2xl text-[15px] leading-[22px] opacity-80">{cardSet.description}</p>}
        </div>
        <div className="flex items-center gap-3">
          <div
            role="progressbar"
            aria-label="세트 기억 확률"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={averagePercent}
            className="h-2 flex-1 overflow-hidden rounded-full bg-foreground/[0.12]"
          >
            <div className="h-full rounded-full bg-foreground transition-[width]" style={{ width: `${averagePercent}%` }} />
          </div>
          <span className="text-xs font-semibold">{summary}</span>
        </div>
        <div className="hidden gap-2 sm:flex">
          <Button
            size="lg"
            onClick={start}
            disabled={!setCards.length}
            className="bg-foreground text-background shadow-none hover:bg-foreground/90"
            leftIcon={<Play className="h-[18px] w-[18px]" />}
          >
            {startLabel}
          </Button>
          <Button
            size="lg"
            variant="outline"
            onClick={() => setChoosingQuiz(true)}
            disabled={!canQuiz}
            title={quizTitle}
            className="border-transparent bg-card/60 shadow-none hover:bg-card"
            leftIcon={<ListChecks className="h-[18px] w-[18px]" />}
          >
            테스트
          </Button>
        </div>
      </section>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={onlyNotRemembered}
          disabled={!canFilter}
          onClick={() => setNotRememberedOnly(!onlyNotRemembered)}
          className={cn(
            'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-opacity disabled:opacity-40',
            onlyNotRemembered
              ? 'border-foreground bg-foreground font-bold text-background'
              : 'border-input bg-card font-medium text-foreground hover:bg-muted'
          )}
        >
          <RotateCcw className="h-4 w-4" />
          익숙하지 않은 카드만 학습
        </button>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <h2 className="text-h2 flex-1">카드 {setCards.length}장</h2>
        <button type="button" onClick={() => onEditSet(cardSet.id)} aria-label="카드 추가하기" className="text-action">
          <Plus className="h-4 w-4" />
          추가
        </button>
      </div>
      <Input
        value={searchQuery}
        onChange={(event) => setSearchQuery(event.target.value)}
        placeholder="찾고 싶은 카드가 있나요?"
        aria-label="카드 내용 검색"
        leftIcon={<Search className="h-[18px] w-[18px]" />}
      />
      <div role="group" aria-label="학습 상태" className="segmented self-start">
        {(
          [
            ['all', `전체 ${setCards.length}`],
            ['forgetting', RECALL_LEVEL_LABEL.forgetting],
            ['fading', RECALL_LEVEL_LABEL.fading],
            ['remembered', RECALL_LEVEL_LABEL.remembered],
          ] as const
        ).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setCardFilter(key)} aria-pressed={cardFilter === key}>
            {label}
          </button>
        ))}
      </div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <p role="status" className="text-label min-w-0 flex-1 truncate">{filteredCards.length}장의 카드</p>
        <CollectionLayoutToggle />
      </div>
      {!filteredCards.length ? (
        <EmptyState
          title={setCards.length ? '조건에 맞는 카드가 없어요' : '첫 카드를 채워보세요'}
          description={
            setCards.length ? '검색어나 학습 상태를 변경해 보세요.' : '질문과 답을 입력하면 학습을 시작할 수 있어요.'
          }
          action={
            setCards.length ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchQuery('');
                  setCardFilter('all');
                }}
              >
                검색 및 필터 초기화
              </Button>
            ) : (
              <Button onClick={() => onEditSet(cardSet.id)} leftIcon={<Plus className="h-[18px] w-[18px]" />}>
                카드 추가하기
              </Button>
            )
          }
        />
      ) : (
        <div className={collectionClassName}>
          {filteredCards.map((card) => (
            <SetCardPreviewItem
              key={card.id}
              layout={layout}
              card={card}
              index={indices.get(card.id) || 0}
              now={now}
              highlighted={card.id === highlightId}
              onEdit={(id) => onEditSet(cardSet.id, id)}
            />
          ))}
        </div>
      )}
      {/* The mobile dock: one clear call to action, always in reach on narrow screens. */}
      <div className="sticky bottom-0 z-20 -mx-4 mt-3 bg-card px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-1px_0_rgb(var(--border)),0_-6px_20px_rgb(23_23_28/0.04)] sm:hidden">
        <div className="flex gap-2">
          <Button onClick={start} disabled={!setCards.length} className="flex-1" leftIcon={<Play className="h-[18px] w-[18px]" />}>
            {startLabel}
          </Button>
          <Button
            variant="secondary"
            onClick={() => setChoosingQuiz(true)}
            disabled={!canQuiz}
            title={quizTitle}
            leftIcon={<ListChecks className="h-[18px] w-[18px]" />}
          >
            테스트
          </Button>
        </div>
      </div>
      <div className="hidden h-8 sm:block" />
      {choosingOrder && (
        <StudyOrderModal
          title={cardSet.title}
          count={studyCount}
          onClose={() => setChoosingOrder(false)}
          onChoose={(shuffle) => {
            setChoosingOrder(false);
            onStartStudy(cardSet.id, shuffle, onlyNotRemembered);
          }}
        />
      )}
      {choosingQuiz && (
        <QuizModeModal
          title={cardSet.title}
          available={quizModes}
          onClose={() => setChoosingQuiz(false)}
          onChoose={(mode) => {
            setChoosingQuiz(false);
            onStartQuiz(cardSet.id, mode);
          }}
        />
      )}
      {moving && (
        <MoveSetModal
          setId={cardSet.id}
          currentFolderId={cardSet.folderId}
          onClose={() => setMoving(false)}
        />
      )}
      <ConfirmModal
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={async () => {
          try { await deleteSet(cardSet.id); } catch { return; }
          setShowDeleteConfirm(false);
          back();
        }}
        title="학습 세트 삭제"
        message={`'${cardSet.title}' 세트와 모든 카드를 삭제할까요? 이 작업은 되돌릴 수 없습니다.`}
        confirmText="세트 삭제"
        isDanger
      />
      <ConfirmModal
        isOpen={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        onConfirm={async () => {
          try { await resetSetProgress(cardSet.id); } catch { return; }
          setShowResetConfirm(false);
        }}
        title="학습 진행도 초기화"
        message="모든 카드를 아직 익히지 않은 상태로 변경합니다. 카드 내용은 유지됩니다."
        confirmText="진행도 초기화"
      />
    </div>
  );
};
