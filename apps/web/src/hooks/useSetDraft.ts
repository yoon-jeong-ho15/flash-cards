import { useCallback, useEffect, useRef, useState } from 'react';
import { isCardEmpty } from '@flashcards/shared';
import { sameCardForms } from '../lib/cardForm';
import { loadSetDraft, removeSetDraft, saveSetDraft, type SetDraftData } from '../services/setDraftStorage';

export type SetFormValues = Pick<SetDraftData, 'title' | 'description' | 'selectedFolderId' | 'cardItems'>;

const hasContent = ({ title, description, cardItems }: SetFormValues): boolean =>
  Boolean(title.trim() || description.trim()) || cardItems.some((card) => !isCardEmpty(card));

const sameValues = (a: SetFormValues, b: SetFormValues): boolean =>
  a.title.trim() === b.title.trim() &&
  (a.description || '').trim() === (b.description || '').trim() &&
  (a.selectedFolderId || null) === (b.selectedFolderId || null) &&
  sameCardForms(a.cardItems, b.cardItems);

interface UseSetDraftOptions {
  uid?: string;
  setId?: string;
  /** What the editor holds now. */
  values: SetFormValues;
  /** The saved set; a draft equal to it is not worth restoring. Read once, on opening. */
  original: () => SetFormValues;
  onRestore: (values: SetFormValues) => void;
  onError: (message: string) => void;
}

/** Keeps unsaved input of the set editor in local storage, and offers it back when the editor opens again. */
export function useSetDraft({ uid, setId, values, original, onRestore, onError }: UseSetDraftOptions) {
  const { title, description, selectedFolderId, cardItems } = values;
  const [draftToRestore, setDraftToRestore] = useState<SetDraftData | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  // Nothing is saved until the user has decided what to do with an earlier draft.
  const [isReady, setReady] = useState(false);
  const stoppedRef = useRef(false);
  const lastSavedJsonRef = useRef('');

  useEffect(() => {
    const draft = loadSetDraft(uid, setId);
    if (draft && hasContent(draft)) {
      if (!sameValues(draft, original())) {
        setDraftToRestore(draft);
        return;
      }
      removeSetDraft(uid, setId);
    }
    setReady(true);
  }, [setId, uid]);

  const restoreDraft = () => {
    if (draftToRestore) {
      const { title, description, selectedFolderId, cardItems, savedAt } = draftToRestore;
      const restored = { title, description, selectedFolderId, cardItems };
      onRestore(restored);
      setLastSavedAt(savedAt);
      lastSavedJsonRef.current = JSON.stringify(restored);
    }
    setDraftToRestore(null);
    setReady(true);
  };

  const discardDraft = () => {
    removeSetDraft(uid, setId);
    setDraftToRestore(null);
    setReady(true);
  };

  /** Removes the draft for good, after a save or a confirmed cancel. */
  const clearDraft = useCallback(() => {
    stoppedRef.current = true;
    removeSetDraft(uid, setId);
    setLastSavedAt(null);
  }, [setId, uid]);

  // Save two seconds after the last change.
  useEffect(() => {
    const current = { title, description, selectedFolderId, cardItems };
    if (!isReady || !hasContent(current)) return;
    const timer = setTimeout(() => {
      const json = JSON.stringify(current);
      if (json === lastSavedJsonRef.current) return;
      const savedAt = Date.now();
      if (saveSetDraft(uid, { setId, ...current, savedAt })) {
        lastSavedJsonRef.current = json;
        setLastSavedAt(savedAt);
      } else {
        setLastSavedAt(null);
        onError('임시 저장 공간이 부족합니다. 내용을 복사하거나 공간을 확보해 주세요.');
      }
    }, 2000);
    return () => clearTimeout(timer);
  }, [title, description, selectedFolderId, cardItems, setId, uid, isReady]);

  // Flush the latest draft on navigation and page close, preserving the account at mount time.
  const latestRef = useRef<SetFormValues | null>(null);
  latestRef.current = isReady ? { title, description, selectedFolderId, cardItems } : null;
  useEffect(() => {
    const flush = () => {
      const latest = latestRef.current;
      if (!stoppedRef.current && latest && hasContent(latest)) {
        saveSetDraft(uid, { setId, ...latest, savedAt: Date.now() });
      }
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, [uid, setId]);

  /** Saves right away, for leaving the editor; false when the draft could not be kept. */
  const saveDraftNow = (): boolean => {
    const latest = latestRef.current;
    if (!latest) return false;
    if (!hasContent(latest)) return true;
    const saved = saveSetDraft(uid, { setId, ...latest, savedAt: Date.now() });
    if (!saved) onError('임시 저장하지 못했어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.');
    return saved;
  };

  return { draftToRestore, lastSavedAt, restoreDraft, discardDraft, clearDraft, saveDraftNow };
}
