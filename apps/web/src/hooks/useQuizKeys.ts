import { useEffect } from 'react';

interface QuizKeys {
  /** A question is on screen; without one, only Escape is a shortcut. */
  asking: boolean;
  answered: boolean;
  onExit: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onDontKnow: () => void;
  /** How many choices the number keys reach, from 1. */
  choiceCount?: number;
  onChoose?: (at: number) => void;
  /** Enter before answering, for a quiz that submits its picks. */
  onSubmit?: () => void;
}

/** The keyboard shortcuts of a quiz screen. */
export function useQuizKeys({ asking, answered, onExit, onPrevious, onNext, onDontKnow, choiceCount = 0, onChoose, onSubmit }: QuizKeys) {
  useEffect(() => {
    /** What the key does here; undefined leaves it to the browser. */
    const actionFor = ({ key, target }: KeyboardEvent): (() => void) | undefined => {
      if (key === 'Escape') return onExit;
      if (!asking) return undefined;
      if (key === '0') return onDontKnow;
      if (key === 'ArrowLeft') return onPrevious;
      const number = Number(key);
      if (onChoose && Number.isInteger(number) && number >= 1 && number <= choiceCount) return () => onChoose(number - 1);
      const focusIn = (selector: string) => Boolean((target as Element).closest?.(selector));
      // Enter on "이전 문제" presses that button instead of submitting or moving on.
      if (key === 'Enter' && focusIn('[data-previous-question]')) return undefined;
      if (answered) return key === 'Enter' || key === 'ArrowRight' ? onNext : undefined;
      // Enter on "모르겠어요" presses that button instead of submitting the picks.
      return key === 'Enter' && !focusIn('[data-dont-know]') ? onSubmit : undefined;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const action = actionFor(event);
      if (!action) return;
      // Enter on a focused choice must not also press it.
      event.preventDefault();
      action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
}
