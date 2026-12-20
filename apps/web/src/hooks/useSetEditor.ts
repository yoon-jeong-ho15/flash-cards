import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isCardEmpty, sortCards } from '@flashcards/shared';
import { showAlert } from '../lib/dialog';
import {
  duplicateCard, emptyCardForm, fromCardForm, insertCard, moveCard, toCardForm, type CardFormItem,
} from '../lib/cardForm';
import { selectSetCards } from '../store/cardSelectors';
import { useFlashcardStore } from '../store/useFlashcardStore';
import { useSetDraft, type SetFormValues } from './useSetDraft';

interface UseSetEditorOptions {
  setId?: string;
  initialFolderId?: string;
  onSaved: (savedSetId: string) => void;
}

export interface SetEditorErrors {
  title?: string;
  general?: string;
}

export const formatDraftTime = (timestamp?: number | null): string => {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
};

export const formatDraftFullDateTime = (timestamp?: number | null): string => {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${year}년 ${month}월 ${day}일 ${hours}:${minutes}`;
};

export const useSetEditor = ({ setId, initialFolderId, onSaved }: UseSetEditorOptions) => {
  const sets = useFlashcardStore((state) => state.sets);
  const cards = useFlashcardStore((state) => selectSetCards(state, setId || ''));
  const folders = useFlashcardStore((state) => state.folders);
  const saveSetWithCards = useFlashcardStore((state) => state.saveSetWithCards);
  const user = useFlashcardStore((state) => state.user);

  const originalSet = setId ? sets.find((s) => s.id === setId) : undefined;
  /** 저장된 세트의 내용. 새 세트면 빈 값입니다. */
  const readOriginal = (): SetFormValues => ({
    title: originalSet?.title ?? '',
    description: originalSet?.description || '',
    selectedFolderId: originalSet ? originalSet.folderId || null : initialFolderId || null,
    cardItems: sortCards(cards).map(toCardForm),
  });

  const [initial] = useState(readOriginal);
  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initial.description);
  const [selectedFolderId, setSelectedFolderId] = useState(initial.selectedFolderId);
  const [cardItems, setCardItems] = useState<CardFormItem[]>(() =>
    initial.cardItems.length ? initial.cardItems : [emptyCardForm(), emptyCardForm()]
  );
  const [newlyAddedCardId, setNewlyAddedCardId] = useState<string | null>(null);
  const [errors, setErrors] = useState<SetEditorErrors>({});

  const fill = (values: SetFormValues) => {
    setTitle(values.title);
    setDescription(values.description);
    setSelectedFolderId(values.selectedFolderId);
    setCardItems(values.cardItems);
  };

  const draft = useSetDraft({
    uid: user?.uid,
    setId,
    values: { title, description, selectedFolderId, cardItems },
    original: readOriginal,
    onRestore: fill,
    onError: (general) => setErrors((previous) => ({ ...previous, general })),
  });

  // Track the original independently of the editable draft. Remote refreshes must not reset inputs.
  const fingerprint = useMemo(() => JSON.stringify({ set: originalSet, cards }), [originalSet, cards]);
  const [baseline, setBaseline] = useState(fingerprint);
  const hasExternalChanges = Boolean(setId && baseline !== fingerprint);
  const reloadOriginal = () => {
    if (!originalSet) return;
    fill(readOriginal());
    setBaseline(fingerprint);
  };

  // 카드 추가 (목록 맨 뒤)
  const handleAddCard = useCallback(() => {
    const card = emptyCardForm();
    setNewlyAddedCardId(card.id || null);
    setCardItems((prev) => [...prev, card]);
  }, []);

  // 특정 카드 바로 뒤에 카드 삽입
  const handleInsertCardAfter = useCallback((index: number) => {
    const card = emptyCardForm();
    setNewlyAddedCardId(card.id || null);
    setCardItems((prev) => insertCard(prev, index + 1, card));
  }, []);

  const cardItemsRef = useRef(cardItems);
  useEffect(() => {
    cardItemsRef.current = cardItems;
  }, [cardItems]);

  const handleRemoveCard = useCallback((index: number) => {
    if (cardItemsRef.current.length <= 1) {
      void showAlert('세트에는 최소 1개의 카드가 필요합니다.', { title: '카드를 삭제할 수 없어요' });
      return;
    }
    setCardItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));
  }, []);

  const handleDuplicateCard = useCallback((index: number) => {
    if (!cardItemsRef.current[index]) return;
    const id = emptyCardForm().id!;
    setNewlyAddedCardId(id);
    setCardItems((prev) => duplicateCard(prev, index, id));
  }, []);

  const handleMoveUp = useCallback((index: number) => setCardItems((prev) => moveCard(prev, index, -1)), []);
  const handleMoveDown = useCallback((index: number) => setCardItems((prev) => moveCard(prev, index, 1)), []);

  const handleUpdateCard = useCallback((index: number, field: keyof CardFormItem, value: any) => {
    setCardItems((prev) => prev.map((c, i) => (i === index ? { ...c, [field]: value } : c)));
  }, []);

  const savingRef = useRef(false);
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    const trimmedTitle = title.trim();
    // 앞뒤가 모두 비어있는 카드(스페이스, 줄바꿈만 있는 카드 포함)는 저장하지 않습니다.
    const validCards = cardItems.filter((c) => !isCardEmpty(c));
    const newErrors: SetEditorErrors = {};
    if (!trimmedTitle) newErrors.title = '세트 제목을 입력해 주세요.';
    if (validCards.length === 0) {
      newErrors.general = '최소 1개 이상의 카드에 단어(앞면) 또는 설명(뒷면)을 입력해야 합니다.';
    }
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    if (savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);
    try {
      const savedSetId = await saveSetWithCards(
        setId || null,
        { title: trimmedTitle, description: description.trim(), folderId: selectedFolderId },
        validCards.map(fromCardForm),
        JSON.parse(baseline)
      );
      // saveSetWithCards returns only after both data and outbox are durable locally.
      draft.clearDraft();
      onSaved(savedSetId);
    } catch (err: any) {
      console.error('세트 저장 중 오류:', err);
      setErrors({
        general: typeof err?.message === 'string' ? err.message : '세트를 저장하는 중 오류가 발생했습니다. 다시 시도해 주세요.',
      });
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  return {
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
    handleInsertCardAfter,
    handleRemoveCard,
    handleDuplicateCard,
    handleMoveUp,
    handleMoveDown,
    /** 카드 순서 전체 재배치 (드래그 앤 드롭용) */
    handleReorderCards: setCardItems,
    handleUpdateCard,
    handleSave,
    isSaving,
    lastSavedAt: draft.lastSavedAt,
    showDraftRestoreModal: draft.draftToRestore !== null,
    draftSavedAt: draft.draftToRestore?.savedAt || null,
    handleRestoreDraft: draft.restoreDraft,
    handleDiscardDraft: draft.discardDraft,
    clearDraft: draft.clearDraft,
    saveDraftNow: draft.saveDraftNow,
  };
};
