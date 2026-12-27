import { useMemo } from 'react';
import type { StudyDays } from '@flashcards/types';
import { loadStudyLog } from '../services/studyLogStorage';
import { useFlashcardStore } from '../store/useFlashcardStore';

/** The study log of the signed-in account (or guest), read again whenever the stored one changed. */
export function useStudyDays(): StudyDays {
  const uid = useFlashcardStore((state) => state.user?.uid);
  const version = useFlashcardStore((state) => state.studyLogVersion);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => loadStudyLog(uid)?.days ?? {}, [uid, version]);
}
