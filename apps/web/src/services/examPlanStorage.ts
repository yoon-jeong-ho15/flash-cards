import { examPlanFromStored, type ExamPlan } from '@flashcards/types';

/** The exam plan lives on this device only, one entry per account (same naming as today's picks). */
export const examPlanStorageKey = (uid?: string) => `flashcards_exam_plan_v1:${uid ? `user:${uid}` : 'guest'}`;

const listeners = new Set<() => void>();

/** Calls `listener` after every saved plan change in this tab. Returns the unsubscribe function. */
export function onExamPlanChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The saved plan, or an empty one when missing or unreadable. */
export function loadExamPlan(uid?: string): ExamPlan {
  try {
    return examPlanFromStored(JSON.parse(localStorage.getItem(examPlanStorageKey(uid)) ?? 'null'));
  } catch {
    return {};
  }
}

/** Returns false when the browser could not store the plan, so the screen can say so. */
export function saveExamPlan(uid: string | undefined, plan: ExamPlan): boolean {
  try {
    localStorage.setItem(examPlanStorageKey(uid), JSON.stringify(plan));
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}
