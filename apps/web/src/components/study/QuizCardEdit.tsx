import React, { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import type { Card } from '../../types';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { EditCardModal } from './EditCardModal';

/**
 * The pencil on an answered question, also opened with E. Give it the card id as `key`, so an open editor
 * closes rather than moving to the next question's card.
 */
export const QuizCardEdit: React.FC<{ card: Card }> = ({ card }) => {
  const updateCard = useFlashcardStore((state) => state.updateCard);
  // The card as it was when the editor opened: saving the answer replaces the card, which must not reset the typing.
  const [editing, setEditing] = useState<Card | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() !== 'e' || document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      setEditing(card);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card]);

  const save = async (updates: { termRichText: string; definitionRichText: string }) => {
    // The store reports a failed save; the editor stays open with what was typed.
    try { await updateCard(card.id, updates); } catch { return; }
    setEditing(null);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setEditing(card)}
        title="카드 내용 수정 (E)"
        aria-label="카드 내용 수정"
        // The negative margin keeps the row as high as its tag, so answering does not move the choices.
        className="-my-2 -mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-icon transition-colors hover:bg-muted hover:text-foreground"
      >
        <Pencil className="h-[17px] w-[17px]" />
      </button>
      <EditCardModal isOpen={editing !== null} onClose={() => setEditing(null)} card={editing} onSave={save} />
    </>
  );
};
