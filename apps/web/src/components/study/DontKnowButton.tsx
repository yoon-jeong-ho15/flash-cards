import React from 'react';
import { Button } from '@/components/ui/button';

interface DontKnowButtonProps {
  /** The question already has an answer. */
  answered: boolean;
  onClick: () => void;
}

/**
 * Gives up on the question, which counts as wrong. It keeps its place after answering, so a double click
 * never lands on the next button, and stays focusable so Enter still moves on.
 */
export const DontKnowButton: React.FC<DontKnowButtonProps> = ({ answered, onClick }) => (
  <Button
    variant="secondary"
    aria-disabled={answered}
    aria-keyshortcuts="0"
    title="단축키 0"
    data-dont-know
    onClick={onClick}
    className="min-w-0 flex-[2] aria-disabled:pointer-events-none aria-disabled:opacity-45"
  >
    모르겠어요
  </Button>
);
