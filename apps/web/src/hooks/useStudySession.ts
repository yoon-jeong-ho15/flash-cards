import { useCurrentCardActions } from './useCurrentCardActions';
import { useStudyRounds } from './useStudyRounds';
import { useStudyShortcuts } from './useStudyShortcuts';
import { useStudySource } from './useStudySource';

interface UseStudySessionOptions {
  setId?: string;
  folderId?: string;
  notRememberedOnly?: boolean;
  shuffle?: boolean;
  onExit: () => void;
}

/** 학습 화면의 상태: 학습할 카드, 라운드 진행, 카드 수정·삭제, 키보드 단축키를 잇습니다. */
export const useStudySession = ({
  setId,
  folderId,
  notRememberedOnly = false,
  shuffle = folderId !== undefined,
  onExit,
}: UseStudySessionOptions) => {
  const { cardSet, folder, sourceCards, readLatestCards } = useStudySource(setId, folderId);
  const rounds = useStudyRounds({
    sourceCards,
    readLatestCards,
    shuffle,
    // 폴더 학습은 항상 전체 카드입니다. '잘 기억함'이 아닌 카드가 없으면 세트도 전체로 시작합니다.
    onlyNotRemembered: notRememberedOnly && folderId === undefined,
    sessionKey: JSON.stringify([setId, folderId, shuffle, notRememberedOnly]),
  });
  const cardActions = useCurrentCardActions(rounds.currentCard);

  useStudyShortcuts({
    isFinishModalOpen: rounds.isFinishModalOpen,
    isDeleteModalOpen: cardActions.isDeleteModalOpen,
    isEditModalOpen: cardActions.isEditModalOpen,
    canEdit: Boolean(rounds.currentCard),
    onCloseFinishModal: rounds.closeFinishModal,
    onCloseDeleteModal: cardActions.closeDeleteModal,
    onCloseEditModal: cardActions.closeEditModal,
    onOpenEditModal: cardActions.openEditModal,
    onFlip: rounds.handleFlip,
    onPrevious: rounds.handlePrevious,
    onNext: rounds.handleNext,
    onExit,
  });

  return {
    set: cardSet,
    folder,
    setCards: sourceCards,
    isShuffle: shuffle,
    ...rounds,
    ...cardActions,
  };
};
