import React, { useState, useCallback, useEffect } from 'react';
import { SetCardEditorItem } from './SetCardEditorItem';
import { SetEditorOutline } from './SetEditorOutline';
import { useSetEditor, formatDraftTime, formatDraftFullDateTime } from '../../hooks/useSetEditor';
import {
  Plus,
  Save,
  Folder as FolderIcon,
  HelpCircle,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { StickyActionBar } from '../common/StickyActionBar';
import { Modal } from '../common/Modal';
import { ChevronDown, Layers } from 'lucide-react';
import { ConfirmModal } from '../common/ConfirmModal';
import { Reorder, AnimatePresence } from 'motion/react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { showConfirm } from '../../lib/dialog';

interface SetEditorProps {
  setId?: string;
  initialFolderId?: string;
  focusCardId?: string;
  onClose: () => void;
  onSaved: (savedSetId: string) => void;
}

export const SetEditor: React.FC<SetEditorProps> = ({
  setId,
  initialFolderId,
  focusCardId,
  onClose,
  onSaved,
}) => {
  const {
    folders,
    hasExternalChanges,
    reloadOriginal,
    title,
    setTitle,
    description,
    setDescription,
    selectedFolderId,
    setSelectedFolderId,
    cardItems,
    newlyAddedCardId,
    errors,
    setErrors,
    handleAddCard,
    handleInsertCard,
    handleInsertCardAfter,
    handleRemoveCard,
    handleDuplicateCard,
    handleMoveUp,
    handleMoveDown,
    handleReorderCards,
    handleUpdateCard,
    handleSave,
    isSaving,
    lastSavedAt,
    showDraftRestoreModal,
    draftSavedAt,
    handleRestoreDraft,
    handleDiscardDraft,
    clearDraft,
    saveDraftNow,
  } = useSetEditor({ setId, initialFolderId, focusCardId, onSaved });

  // 좌측 카드 목차에서 선택된 인덱스 및 활성 카드 상태
  const [activeCardId, setActiveCardId] = useState<string | undefined>(focusCardId);
  const [activeOutlineIndex, setActiveOutlineIndex] = useState<number | undefined>(() => {
    if (focusCardId) {
      const idx = cardItems.findIndex((c) => c.id === focusCardId);
      return idx !== -1 ? idx : undefined;
    }
    return undefined;
  });
  const [highlightCardId, setHighlightCardId] = useState<string | undefined>(focusCardId);
  const [metadataOpen, setMetadataOpen] = useState(Boolean(setId));
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const handleRequestClose = useCallback(() => {
    setShowCancelConfirm(true);
  }, []);

  const handleConfirmClose = useCallback(() => {
    setShowCancelConfirm(false);
    clearDraft();
    onClose();
  }, [clearDraft, onClose]);

  // 목차 항목이 뷰포트 안에 보이도록 스크롤하는 헬퍼
  const scrollOutlineIntoView = useCallback((index: number) => {
    const outlineEl = document.getElementById(`outline-card-${index}`);
    if (outlineEl) {
      outlineEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, []);

  // 카드 목록(cardItems) 변경 시(순서 이동, 추가, 삭제 등) 활성 카드의 인덱스 동기화
  useEffect(() => {
    if (activeCardId) {
      const idx = cardItems.findIndex((c) => c.id === activeCardId);
      if (idx !== -1 && idx !== activeOutlineIndex) {
        setActiveOutlineIndex(idx);
      }
    }
  }, [cardItems, activeCardId, activeOutlineIndex]);

  // 1. 목차에서 카드 클릭 시 (기존 하이라이트 및 스크롤 방식 100% 유지)
  const handleSelectCardFromOutline = useCallback(
    (index: number) => {
      setActiveOutlineIndex(index);
      const targetCard = cardItems[index];
      if (targetCard?.id) {
        setActiveCardId(targetCard.id);
      }
      const targetEl = document.getElementById(`card-editor-${index}`);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (targetCard?.id) {
          setHighlightCardId(targetCard.id);
          setTimeout(() => {
            setHighlightCardId((prev) => (prev === targetCard.id ? undefined : prev));
          }, 2000);
        }
      }
    },
    [cardItems]
  );

  // 2. 본문 카드에 포커스를 두었을 때
  const handleCardFocus = useCallback(
    (index: number, cardId?: string) => {
      setActiveOutlineIndex((prev) => (prev === index ? prev : index));
      if (cardId) {
        setActiveCardId((prev) => (prev === cardId ? prev : cardId));
      }
      scrollOutlineIntoView(index);
    },
    [scrollOutlineIntoView]
  );

  // 3. 순서를 움직이기 위해 핸들을 잡았을 때
  const handleCardGrab = useCallback(
    (index: number, cardId?: string) => {
      setActiveOutlineIndex(index);
      if (cardId) {
        setActiveCardId(cardId);
      }
      scrollOutlineIntoView(index);
    },
    [scrollOutlineIntoView]
  );

  return (
    <div className="relative pb-8">
      {/* 상단 Sticky 메뉴바 */}
      <StickyActionBar
        onBack={handleRequestClose}
        iconOnlyBack
        backTitle="취소하고 뒤로 가기"
        title={setId ? '학습 세트 편집' : '새 학습 세트'}
        description={
          lastSavedAt
            ? `기기에 임시 저장됨 · ${formatDraftTime(lastSavedAt)}`
            : '배우고 싶은 내용을 나만의 카드에 담아보세요.'
        }
        right={
          <>
            {lastSavedAt && (
              <div
                className="mr-1 hidden select-none items-center gap-1.5 text-xs font-semibold text-muted-foreground md:inline-flex"
                title="브라우저에 안전하게 임시 저장되었습니다."
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                <span>임시 저장됨 ({formatDraftTime(lastSavedAt)})</span>
              </div>
            )}
            <Button
              variant="default"
              size="sm"
              onClick={handleSave}
              isLoading={isSaving}
              leftIcon={<Save className="w-4 h-4" />}
            >
              <span>저장하기</span>
            </Button>
          </>
        }
      />

      {/* 본문 콘텐츠 컨테이너 (데스크탑: 좌측 목차 + 우측 폼 2열 배치) */}
      <div className="page-container max-w-[1280px]">
        <div className="lg:flex lg:gap-8 lg:items-start">
          {/* 좌측 카드 목차 사이드바 (데스크탑 고정 사이드바) */}
          <div className="hidden lg:block shrink-0 sticky top-20 self-start z-20">
            <SetEditorOutline
              cards={cardItems}
              activeIndex={activeOutlineIndex}
              activeCardId={activeCardId}
              onSelectCard={handleSelectCardFromOutline}
              onReorderCards={handleReorderCards}
              onGrabCardHandle={handleCardGrab}
              onAddCard={handleAddCard}
              onRemoveCard={handleRemoveCard}
            />
          </div>

          {/* 우측 메인 에디터 (기존 카드 폼 100% 유지) */}
          <div className="flex-1 min-w-0 space-y-6">
            {errors.general && (
              <div
                role="alert"
                className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive flex items-center gap-2 text-sm font-medium"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errors.general}</span>
              </div>
            )}

            {/* 세트 메타데이터 설정 (제목, 설명, 폴더) */}
            <div className="mb-6">
              <h2 className="page-title">
                {setId ? '기억을 더 선명하게' : '무엇을 기억하고 싶나요?'}
              </h2>
              <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
                질문에는 떠올리고 싶은 내용을, 답변에는 나만의 설명을 적어주세요.
              </p>
            </div>
            <Card className="space-y-4 p-4 sm:p-5">
              <div>
                <Label htmlFor="set-title" required>
                  학습 세트 제목
                </Label>
                <Input
                  id="set-title"
                  aria-required="true"
                  aria-invalid={Boolean(errors.title)}
                  aria-describedby={errors.title ? 'set-title-error' : undefined}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
                  }}
                  placeholder="예: 이번 주에 기억할 영어 표현"
                  error={errors.title}
                  autoFocus={!focusCardId && !setId}
                />
                {errors.title && (
                  <p
                    id="set-title-error"
                    role="alert"
                    className="mt-1 text-xs text-destructive font-medium"
                  >
                    {errors.title}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setMetadataOpen(!metadataOpen)}
                aria-expanded={metadataOpen}
                className="flex min-h-10 w-full items-center justify-between text-xs text-muted-foreground hover:text-primary"
              >
                설명과 폴더 설정
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${metadataOpen ? 'rotate-180' : ''}`}
                />
              </button>
              {metadataOpen && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="set-description">설명 (선택)</Label>
                    <Input
                      id="set-description"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="세트에 대한 간단한 설명을 입력하세요"
                    />
                  </div>

                  <div>
                    <Label htmlFor="set-folder" className="flex items-center gap-1.5">
                      <FolderIcon className="w-3.5 h-3.5 text-muted-foreground" />
                      소속 폴더 (선택)
                    </Label>
                    <select
                      id="set-folder"
                      value={selectedFolderId || ''}
                      onChange={(e) => setSelectedFolderId(e.target.value ? e.target.value : null)}
                      className="field"
                    >
                      <option value="">미분류</option>
                      {folders.filter((f) => !f.archivedAt || f.id === selectedFolderId).map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </Card>

            <div
              className="no-scrollbar sticky top-14 z-20 -mx-1 flex gap-2 overflow-x-auto rounded-card bg-background/95 p-2 shadow-card backdrop-blur-lg lg:hidden"
              aria-label="카드 목차"
            >
              {cardItems.map((card, index) => (
                <button
                  key={card.id || index}
                  type="button"
                  tabIndex={-1}
                  onClick={() => handleSelectCardFromOutline(index)}
                  aria-label={`카드 ${index + 1}로 이동`}
                  aria-pressed={activeOutlineIndex === index}
                  className={`flex h-10 min-w-10 items-center justify-center rounded-full px-3 text-xs font-semibold ${activeOutlineIndex === index ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground'}`}
                >
                  {String(index + 1).padStart(2, '0')}
                </button>
              ))}
              <Button
                variant="secondary"
                size="icon"
                onClick={handleAddCard}
                tabIndex={-1}
                aria-label="카드 추가"
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
            {/* 카드 리스트 섹션 */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-h2">카드 {cardItems.length}장</h2>
                </div>

                <button type="button" tabIndex={-1} onClick={handleAddCard} className="text-action">
                  <Plus className="h-4 w-4" />
                  추가
                </button>
              </div>

              {hasExternalChanges && (
                <div
                  role="status"
                  className="mb-4 rounded-control bg-warm-soft p-3 text-sm text-warm"
                >
                  다른 곳에서 세트가 변경되었습니다. 작성 중인 내용은 유지됩니다. 저장하면 현재 편집
                  내용이 반영됩니다.
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    tabIndex={-1}
                    className="ml-2"
                    onClick={() => {
                      void showConfirm('작성 중인 내용을 버리고 최신 저장 내용을 불러올까요?', {
                        title: '최신 내용을 불러올까요?',
                        confirmText: '불러오기',
                        isDanger: true,
                      }).then((ok) => {
                        if (ok) reloadOriginal();
                      });
                    }}
                  >
                    최신 내용 불러오기
                  </Button>
                </div>
              )}

              <Reorder.Group
                axis="y"
                values={cardItems}
                onReorder={handleReorderCards}
                className="space-y-0"
              >
                <AnimatePresence initial={false}>
                  {cardItems.map((card, index) => (
                    <SetCardEditorItem
                      key={card.id || `temp-${index}`}
                      index={index}
                      card={card}
                      totalCards={cardItems.length}
                      autoFocusFront={card.id === focusCardId || card.id === newlyAddedCardId}
                      isTargetFocus={
                        card.id === focusCardId || (Boolean(card.id) && card.id === highlightCardId)
                      }
                      onUpdate={handleUpdateCard}
                      onMoveUp={handleMoveUp}
                      onMoveDown={handleMoveDown}
                      onDuplicate={handleDuplicateCard}
                      onRemove={handleRemoveCard}
                      onInsertAfter={handleInsertCardAfter}
                      onFocusCard={handleCardFocus}
                      onGrabCardHandle={handleCardGrab}
                    />
                  ))}
                </AnimatePresence>
              </Reorder.Group>

              {/* 하단 카드 추가 큰 버튼 */}
              <button
                type="button"
                tabIndex={0}
                onClick={handleAddCard}
                className="flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-card bg-tint text-[15px] font-bold text-primary transition-colors hover:bg-accent"
              >
                <Plus className="w-4 h-4" />
                <span>새 카드 추가하기</span>
              </button>
            </div>

            {/* 하단 저장 바 */}
            <div className="sticky bottom-0 z-30 -mx-4 flex items-center gap-3 bg-card px-4 py-3 shadow-[0_-1px_0_rgb(var(--border)),0_-6px_20px_rgb(23_23_28/0.04)] sm:mx-0 sm:rounded-card sm:shadow-card">
              <Button variant="secondary" tabIndex={-1} onClick={handleRequestClose}>
                취소
              </Button>
              <Button
                variant="default"
                tabIndex={-1}
                onClick={handleSave}
                isLoading={isSaving}
                leftIcon={<Save className="w-4 h-4" />}
                className="flex-1"
              >
                <span>{setId ? '변경사항 저장' : '세트 저장'}</span>
              </Button>
            </div>

            {/* 팁 안내문 */}
            <div className="flex items-start gap-2.5 rounded-card bg-muted p-4 text-xs leading-relaxed text-muted-foreground">
              <HelpCircle className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-foreground">작성 팁:</span> 앞면에는 핵심 단어나
                문제를, 뒷면에는 정답과 상세한 해설을 적어보세요. 서식 툴바를 이용해 굵은 글씨,
                형광펜, 목록 등을 활용하면 복습 효율이 극대화됩니다.
              </div>
            </div>
          </div>
        </div>
      </div>

      <Modal
        isOpen={showCancelConfirm}
        onClose={() => setShowCancelConfirm(false)}
        title="작성 중인 세트를 닫을까요?"
        icon={<Layers className="h-5 w-5 text-primary" />}
      >
        <p className="mb-6 text-sm leading-6 text-muted-foreground">
          임시 저장하면 다음에 이 브라우저에서 이어서 작성할 수 있어요. 정식 저장하려면 편집 화면의
          저장 버튼을 눌러주세요.
        </p>
        <div className="space-y-3">
          <Button
            className="w-full"
            leftIcon={<Save className="h-4 w-4" />}
            onClick={() => {
              if (saveDraftNow()) {
                setShowCancelConfirm(false);
                onClose();
              } else setShowCancelConfirm(false);
            }}
          >
            임시 저장 후 나가기
          </Button>
          <Button className="w-full" variant="outline" onClick={() => setShowCancelConfirm(false)}>
            계속 작성하기
          </Button>
          <Button
            className="w-full text-destructive hover:text-destructive"
            variant="ghost"
            onClick={handleConfirmClose}
          >
            변경 버리고 나가기
          </Button>
        </div>
      </Modal>

      {/* 작성 중이던 임시 저장본 복원 확인 모달 */}
      <ConfirmModal
        isOpen={showDraftRestoreModal}
        onClose={handleDiscardDraft}
        onConfirm={handleRestoreDraft}
        title="작성 중이던 내용 복원"
        message={`이전에 저장하지 않고 종료된 임시 저장본이 있습니다.\n(저장 일시: ${formatDraftFullDateTime(draftSavedAt)})\n\n임시 저장된 내용을 복원하여 계속 편집하시겠습니까?`}
        confirmText="복원하기"
        cancelText="새로 작성"
        isDanger={false}
      />
    </div>
  );
};
