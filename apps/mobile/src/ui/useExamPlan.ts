import { useCallback, useMemo } from 'react';
import { examPlanFromStored, type ExamPlan } from '@flashcards/types';
import { store, useStore } from '../platform/runtime';

/** The exam plan of this account on this device. `update` changes the given fields; an undefined value removes one. */
export function useExamPlan(): { plan: ExamPlan; update: (patch: Partial<ExamPlan>) => Promise<void> } {
  const { preferences } = useStore();
  const plan = useMemo(() => examPlanFromStored(preferences.examPlan), [preferences.examPlan]);
  const update = useCallback(
    (patch: Partial<ExamPlan>) =>
      store.setPreferences({ examPlan: examPlanFromStored({ ...store.getState().preferences.examPlan, ...patch }) }),
    [],
  );
  return { plan, update };
}
