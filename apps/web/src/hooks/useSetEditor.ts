import { selectSetCards, indexCards } from '../store/cardSelectors';
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useFlashcardStore } from '../store/useFlashcardStore';
import { CardFormItem } from '../components/set/SetCardEditorItem';
import { sortCardsByOrder } from '../services/flashcardService';
import { isCardItemEmpty } from '../utils/cardValidation';
import { showAlert } from '../lib/dialog';
import {
  SetDraftData,
  loadSetDraft,
  saveSetDraft,
  removeSetDraft,
} from '../services/setDraftStorage';

interface UseSetEditorOptions {
  setId?: string;
  initialFolderId?: string;
  focusCardId?: string;
  onSaved: (savedSetId: string) => void;
}

export interface SetEditorErrors {
  title?: string;
  general?: string;
}

const isDraftMeaningful = (
  title: string,
  description: string,
  cardItems: CardFormItem[]
): boolean => {
  if (title.trim()) return true;
  if (description.trim()) return true;
  return cardItems.some((c) => !isCardItemEmpty(c));
};

const isDraftDifferentFromOriginal = (
  draft: SetDraftData,
  origTitle: string,
  origDesc: string,
  origFolderId: string | null,
  origCards: CardFormItem[]
): boolean => {
  if (draft.title.trim() !== origTitle.trim()) return true;
  if ((draft.description || '').trim() !== (origDesc || '').trim()) return true;
  if ((draft.selectedFolderId || null) !== (origFolderId || null)) return true;
  if (draft.cardItems.length !== origCards.length) return true;

  for (let i = 0; i < draft.cardItems.length; i++) {
    const dc = draft.cardItems[i];
    const oc = origCards[i];
    if (dc.termRichText !== oc.termRichText) return true;
    if (dc.definitionRichText !== oc.definitionRichText) return true;
    if (dc.frontImageUrl !== oc.frontImageUrl) return true;
    if ((dc.backImageUrl || dc.imageUrl) !== (oc.backImageUrl || oc.imageUrl)) return true;
  }
  return false;
};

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

const createTempCardId = () => `temp-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

const createEmptyCardItem = (): CardFormItem => ({
  id: createTempCardId(),
  termRichText: '',
  definitionRichText: '',
});

export const useSetEditor = ({
  setId,
  initialFolderId,
  focusCardId,
  onSaved,
}: UseSetEditorOptions) => {
  const sets = useFlashcardStore((state) => state.sets);
  const cards = useFlashcardStore((state) => selectSetCards(state, setId || ''));
  const folders = useFlashcardStore((state) => state.folders);
  const saveSetWithCards = useFlashcardStore((state) => state.saveSetWithCards);
  const user = useFlashcardStore((state) => state.user);

  const [title, setTitle] = useState(() => {
    if (setId) {
      const existingSet = sets.find((s) => s.id === setId);
      if (existingSet) return existingSet.title;
    }
    return '';
  });
  const [description, setDescription] = useState(() => {
    if (setId) {
      const existingSet = sets.find((s) => s.id === setId);
      if (existingSet) return existingSet.description || '';
    }
    return '';
  });
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(() => {
    if (setId) {
      const existingSet = sets.find((s) => s.id === setId);
      if (existingSet) return existingSet.folderId || null;
    }
    return initialFolderId || null;
  });
  const [cardItems, setCardItems] = useState<CardFormItem[]>(() => {
    if (setId) {
      const existingCards = sortCardsByOrder(cards.filter((c) => c.setId === setId));
      if (existingCards.length > 0) {
        return existingCards.map((c) => ({
          id: c.id,
          order: c.order,
          termRichText: c.termRichText,
          definitionRichText: c.definitionRichText,
          frontImageUrl: c.frontImageUrl,
          backImageUrl: c.backImageUrl || c.imageUrl,
          imageUrl: c.imageUrl || c.backImageUrl,
        }));
      }
    }
    return [createEmptyCardItem(), createEmptyCardItem()];
  });
  const [newlyAddedCardId, setNewlyAddedCardId] = useState<string | null>(null);
  const [errors, setErrors] = useState<SetEditorErrors>({});

  // 임시 저장(Draft) 관련 상태
  const [draftToRestore, setDraftToRestore] = useState<SetDraftData | null>(null);
  const [showDraftRestoreModal, setShowDraftRestoreModal] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [isReadyForAutoSave, setReadyForAutoSave] = useState(false);
  const skipDraftFlushRef = useRef(false);
  const lastSavedJsonRef = useRef<string>('');

  // 마운트 시 로컬 임시 저장본(Draft) 확인
  useEffect(() => {
    const draft = loadSetDraft(user?.uid, setId);
    if (draft && isDraftMeaningful(draft.title, draft.description, draft.cardItems)) {
      let origTitle = '';
      let origDesc = '';
      let origFolderId: string | null = initialFolderId || null;
      let origCards: CardFormItem[] = [];

      if (setId) {
        const existingSet = sets.find((s) => s.id === setId);
        if (existingSet) {
          origTitle = existingSet.title;
          origDesc = existingSet.description || '';
          origFolderId = existingSet.folderId || null;
          origCards = sortCardsByOrder(cards.filter((c) => c.setId === setId)).map((c) => ({
            id: c.id,
            order: c.order,
            termRichText: c.termRichText,
            definitionRichText: c.definitionRichText,
            frontImageUrl: c.frontImageUrl,
            backImageUrl: c.backImageUrl || c.imageUrl,
            imageUrl: c.imageUrl || c.backImageUrl,
          }));
        }
      }

      if (isDraftDifferentFromOriginal(draft, origTitle, origDesc, origFolderId, origCards)) {
        setDraftToRestore(draft);
        setShowDraftRestoreModal(true);
        // 복원 여부 결정을 기다리는 동안 자동 저장 보류
        return;
      } else {
        removeSetDraft(user?.uid, setId);
      }
    }

    setReadyForAutoSave(true);
  }, [setId, user?.uid]);

  // 임시 저장본 복원 실행
  const handleRestoreDraft = useCallback(() => {
    if (draftToRestore) {
      setTitle(draftToRestore.title);
      setDescription(draftToRestore.description);
      setSelectedFolderId(draftToRestore.selectedFolderId);
      setCardItems(draftToRestore.cardItems);
      setLastSavedAt(draftToRestore.savedAt);
      lastSavedJsonRef.current = JSON.stringify({
        title: draftToRestore.title,
        description: draftToRestore.description,
        selectedFolderId: draftToRestore.selectedFolderId,
        cardItems: draftToRestore.cardItems,
      });
    }
    setDraftToRestore(null);
    setShowDraftRestoreModal(false);
    setReadyForAutoSave(true);
  }, [draftToRestore]);

  // 임시 저장본 삭제하고 원본/초기 상태 유지
  const handleDiscardDraft = useCallback(() => {
    removeSetDraft(user?.uid, setId);
    setDraftToRestore(null);
    setShowDraftRestoreModal(false);
    setReadyForAutoSave(true);
  }, [setId, user?.uid]);

  // 임시 저장본 완전 제거 (정식 저장 성공 또는 취소 확인 시)
  const clearDraft = useCallback(() => {
    skipDraftFlushRef.current = true;
    removeSetDraft(user?.uid, setId);
    setLastSavedAt(null);
  }, [setId, user?.uid]);

  // 주기적 로컬 임시 저장 (디바운스 2초 + 내용 변경 감지)
  useEffect(() => {
    if (!isReadyForAutoSave) return;

    if (!isDraftMeaningful(title, description, cardItems)) {
      return;
    }

    const currentData = {
      title,
      description,
      selectedFolderId,
      cardItems,
    };
    const timer = setTimeout(() => {
      const currentJson = JSON.stringify(currentData);
      if (currentJson === lastSavedJsonRef.current) return;
      const now = Date.now();
      const saved = saveSetDraft(user?.uid, {
        setId,
        title,
        description,
        selectedFolderId,
        cardItems,
        savedAt: now,
      });
      if (saved) {
        lastSavedJsonRef.current = currentJson;
        setLastSavedAt(now);
      } else {
        setLastSavedAt(null);
        setErrors((previous) => ({
          ...previous,
          general: '임시 저장 공간이 부족합니다. 내용을 복사하거나 공간을 확보해 주세요.',
        }));
      }
    }, 2000);

    return () => clearTimeout(timer);
  }, [title, description, selectedFolderId, cardItems, setId, user?.uid, isReadyForAutoSave]);

  // Track the original independently of the editable draft. Remote refreshes must not reset inputs.
  const originalSet = sets.find((s) => s.id === setId);
  const fingerprint = useMemo(
    () => JSON.stringify({ set: originalSet, cards: cards.filter(card => card.setId === setId) }),
    [originalSet, cards, setId]
  );
  const [baseline, setBaseline] = useState(fingerprint);
  const hasExternalChanges = Boolean(setId && baseline !== fingerprint);
  const reloadOriginal = useCallback(() => {
    const cardSet = sets.find((s) => s.id === setId);
    if (!cardSet) return;
    setTitle(cardSet.title);
    setDescription(cardSet.description || '');
    setSelectedFolderId(cardSet.folderId || null);
    setCardItems(sortCardsByOrder(cards.filter((c) => c.setId === setId)));
    setBaseline(fingerprint);
  }, [sets, cards, setId, fingerprint]);

  // Flush the latest draft on navigation and page close, preserving the account at mount time.
  const latestDraftRef = useRef<SetDraftData | null>(null);
  latestDraftRef.current = isReadyForAutoSave
    ? {
        setId,
        title,
        description,
        selectedFolderId,
        cardItems,
        savedAt: Date.now(),
      }
    : null;
  useEffect(() => {
    const flush = () => {
      const draft = latestDraftRef.current;
      if (
        !skipDraftFlushRef.current &&
        draft &&
        isDraftMeaningful(draft.title, draft.description, draft.cardItems)
      ) {
        saveSetDraft(user?.uid, draft);
      }
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, [user?.uid, setId]);

  const saveDraftNow = useCallback(() => {
    const draft = latestDraftRef.current;
    if (!draft) return false;
    if (!isDraftMeaningful(draft.title, draft.description, draft.cardItems)) return true;
    const saved = saveSetDraft(user?.uid, { ...draft, savedAt: Date.now() });
    if (!saved)
      setErrors((previous) => ({
        ...previous,
        general: '임시 저장하지 못했어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.',
      }));
    return saved;
  }, [user?.uid]);

  // 카드 추가
  const handleAddCard = useCallback(() => {
    const newCard = createEmptyCardItem();
    setNewlyAddedCardId(newCard.id || null);
    setCardItems((prev) => [...prev, newCard]);
  }, []);

  // 특정 위치에 카드 삽입
  const handleInsertCard = useCallback((index: number) => {
    const newCard = createEmptyCardItem();
    setNewlyAddedCardId(newCard.id || null);
    setCardItems((prev) => {
      const copy = [...prev];
      copy.splice(index, 0, newCard);
      return copy;
    });
  }, []);

  // 특정 카드 바로 뒤에 카드 삽입 (메모이제이션 콜백)
  const handleInsertCardAfter = useCallback(
    (index: number) => {
      handleInsertCard(index + 1);
    },
    [handleInsertCard]
  );

  const cardItemsRef = useRef(cardItems);
  useEffect(() => {
    cardItemsRef.current = cardItems;
  }, [cardItems]);

  // 카드 삭제
  const handleRemoveCard = useCallback((index: number) => {
    if (cardItemsRef.current.length <= 1) {
      void showAlert('세트에는 최소 1개의 카드가 필요합니다.', { title: '카드를 삭제할 수 없어요' });
      return;
    }
    setCardItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));
  }, []);

  // 카드 복제
  const handleDuplicateCard = useCallback((index: number) => {
    const target = cardItemsRef.current[index];
    if (!target) return;
    const newId = createTempCardId();
    setNewlyAddedCardId(newId);
    setCardItems((prev) => {
      const currentTarget = prev[index];
      if (!currentTarget) return prev;
      const newCard: CardFormItem = {
        id: newId,
        termRichText: currentTarget.termRichText,
        definitionRichText: currentTarget.definitionRichText,
        frontImageUrl: currentTarget.frontImageUrl,
        backImageUrl: currentTarget.backImageUrl,
        imageUrl: currentTarget.imageUrl,
      };
      const updated = [...prev];
      updated.splice(index + 1, 0, newCard);
      return updated;
    });
  }, []);

  // 순서 변경 (위로)
  const handleMoveUp = useCallback((index: number) => {
    if (index === 0) return;
    setCardItems((prev) => {
      const copy = [...prev];
      const temp = copy[index - 1];
      copy[index - 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  }, []);

  // 순서 변경 (아래로)
  const handleMoveDown = useCallback((index: number) => {
    setCardItems((prev) => {
      if (index === prev.length - 1) return prev;
      const copy = [...prev];
      const temp = copy[index + 1];
      copy[index + 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  }, []);

  // 카드 순서 전체 재배치 (드래그 앤 드롭용)
  const handleReorderCards = useCallback((newCards: CardFormItem[]) => {
    setCardItems(newCards);
  }, []);

  // 개별 카드 업데이트
  const handleUpdateCard = useCallback((index: number, field: keyof CardFormItem, value: any) => {
    setCardItems((prev) => prev.map((c, i) => (i === index ? { ...c, [field]: value } : c)));
  }, []);

  const savingRef = useRef(false);
  const [isSaving, setIsSaving] = useState(false);

  // 저장 처리
  const handleSave = useCallback(async () => {
    const trimmedTitle = title.trim();
    const newErrors: SetEditorErrors = {};

    if (!trimmedTitle) {
      newErrors.title = '세트 제목을 입력해 주세요.';
    }

    // 앞뒤가 모두 비어있는 카드(스페이스, 줄바꿈만 있는 카드 포함)를 자동으로 제외/삭제
    const validCards = cardItems.filter((c) => !isCardItemEmpty(c));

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
      // Existing cards carry their current score through the save unchanged.
      const savedCards = indexCards(cards).byId;
      const savedSetId = await saveSetWithCards(
        setId || null,
        {
          title: trimmedTitle,
          description: description.trim(),
          folderId: selectedFolderId,
        },
        validCards.map((c, index) => ({
          id: c.id && c.id.startsWith('temp-') ? undefined : c.id,
          order: index,
          termRichText: c.termRichText || '<p></p>',
          definitionRichText: c.definitionRichText || '<p></p>',
          frontImageUrl: c.frontImageUrl,
          backImageUrl: c.backImageUrl || c.imageUrl,
          imageUrl: c.imageUrl || c.backImageUrl,
          familiarity: c.id ? savedCards.get(c.id)?.familiarity : undefined,
          familiarityAt: c.id ? savedCards.get(c.id)?.familiarityAt : undefined,
        })),
        JSON.parse(baseline)
      );

      // saveSetWithCards returns only after both data and outbox are durable locally.
      skipDraftFlushRef.current = true;
      removeSetDraft(user?.uid, setId);
      setLastSavedAt(null);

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
  }, [
    title,
    cardItems,
    description,
    selectedFolderId,
    setId,
    cards,
    saveSetWithCards,
    baseline,
    onSaved,
    user?.uid,
  ]);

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
    draftSavedAt: draftToRestore?.savedAt || null,
    handleRestoreDraft,
    handleDiscardDraft,
    clearDraft,
    saveDraftNow,
  };
};
