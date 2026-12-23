import { useCallback, useState } from 'react';
import type { Card } from '../types';
import { useFlashcardStore } from '../store/useFlashcardStore';

/** 학습 중 보고 있는 카드를 고치거나 지우는 모달과 저장. */
export function useCurrentCardActions(currentCard: Card | null) {
  const updateCard = useFlashcardStore((state) => state.updateCard);
  const deleteCard = useFlashcardStore((state) => state.deleteCard);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);

  const openEditModal = useCallback(() => setIsEditModalOpen(true), []);
  const closeEditModal = useCallback(() => setIsEditModalOpen(false), []);
  const openDeleteModal = useCallback(() => setIsDeleteModalOpen(true), []);
  const closeDeleteModal = useCallback(() => setIsDeleteModalOpen(false), []);

  const handleUpdateCurrentCard = useCallback(
    async (updates: { termRichText: string; definitionRichText: string }) => {
      if (!currentCard) return;
      // 저장하지 못하면 입력한 내용을 잃지 않도록 모달을 열어 둡니다.
      try { await updateCard(currentCard.id, updates); } catch { return; }
      closeEditModal();
    },
    [currentCard, updateCard, closeEditModal]
  );

  const handleDeleteCurrentCard = useCallback(async () => {
    if (!currentCard) return;
    // 스토어에서 지우면 세션 목록과 위치는 reconcileSession이 맞춥니다.
    try { await deleteCard(currentCard.id); } catch { return; }
    closeDeleteModal();
    closeEditModal();
  }, [currentCard, deleteCard, closeDeleteModal, closeEditModal]);

  return {
    isEditModalOpen,
    isDeleteModalOpen,
    openEditModal,
    closeEditModal,
    openDeleteModal,
    closeDeleteModal,
    handleUpdateCurrentCard,
    handleDeleteCurrentCard,
  };
}
