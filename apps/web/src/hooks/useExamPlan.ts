import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ExamPlan } from '@flashcards/types';
import { useFlashcardStore } from '../store/useFlashcardStore';
import { loadExamPlan, onExamPlanChange, saveExamPlan } from '../services/examPlanStorage';

/**
 * The exam plan of the signed-in account (or guest). `update` changes the given fields, an undefined value
 * removes one, and it returns false when the change could not be saved.
 */
export function useExamPlan(): { plan: ExamPlan; update: (patch: Partial<ExamPlan>) => boolean } {
  const uid = useFlashcardStore((state) => state.user?.uid);
  const [version, setVersion] = useState(0);
  useEffect(() => onExamPlanChange(() => setVersion((current) => current + 1)), []);
  // version re-reads the plan after a save.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => loadExamPlan(uid), [uid, version]);
  const update = useCallback(
    (patch: Partial<ExamPlan>) => saveExamPlan(uid, { ...loadExamPlan(uid), ...patch }),
    [uid]
  );
  return { plan, update };
}
