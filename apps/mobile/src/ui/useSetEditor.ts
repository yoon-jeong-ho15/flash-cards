import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from "react";
import { randomUUID } from "expo-crypto";
import type { CardInput } from "../core/types";
import { orderedCards } from "../core/content";
import { store, useStore } from "../platform/runtime";
import { attempt, showDialog, showError } from "./kit";
import type { ComposerHandle } from "./CardComposer";
import { useSetDraft } from "./useSetDraft";

const newCardId = () => `temp-${randomUUID()}`;
const emptyCard = (): CardInput => ({
  id: newCardId(),
  termRichText: "",
  definitionRichText: "",
});
const orderKey = (card: CardInput, index: number) => card.id || `index-${index}`;
const insertAfter = (cards: CardInput[], index: number, card: CardInput) =>
  [...cards.slice(0, index + 1), card, ...cards.slice(index + 1)];

export interface SetEditorOptions {
  setId?: string;
  folderId?: string;
  focusCardId?: string;
  appendCard?: boolean;
  onClose: () => void;
  onSaved: (id: string) => void;
  guard: MutableRefObject<(() => void) | null>;
}

/** The set being edited: its draft, the card in the editor, and leaving or saving. */
export function useSetEditor({ setId, folderId, focusCardId, appendCard = false, onClose, onSaved, guard }: SetEditorOptions) {
  const state = useStore();
  const original = state.sets.find((d) => d.id === setId);
  const originalCards = orderedCards(state.cards, setId || "");
  const fingerprint = JSON.stringify([original, originalCards]);
  const [baseline, setBaseline] = useState(fingerprint);
  const {
    draft, change, ready, busy: draftBusy, savedAt, draftError, restore, dirty,
    read, applyRestore, discardRestore, discardAndLeave, saveAndLeave, saveSet,
  } = useSetDraft(setId, folderId, () => ({
    title: original?.title || "",
    description: original?.description || "",
    folderId: original?.folderId || folderId || null,
    cards: originalCards.length
      ? appendCard
        ? [...originalCards, emptyCard()]
        : originalCards
      : [emptyCard(), emptyCard()],
    savedAt: 0,
  }));
  const [selected, setSelected] = useState(() =>
    appendCard && !focusCardId
      ? originalCards.length
      : Math.max(
          0,
          draft.cards.findIndex((c) => c.id === focusCardId),
        ),
  );
  const [changingCard, setChangingCard] = useState(false);
  // Set before the next render, unlike the state, and kept until the next card is on screen.
  const changing = useRef(false);
  useLayoutEffect(() => { changing.current = changingCard; });
  const busy = changingCard || draftBusy;
  const composer = useRef<ComposerHandle>(null);
  const changedElsewhere = Boolean(setId && fingerprint !== baseline);

  const updateSelectedCard = (card: CardInput) =>
    change((current) => {
      const cards = [...current.cards];
      cards[selected] = card;
      return { cards };
    });
  /** Takes the text still held by the editor into the draft. */
  const flush = async () => {
    if (!composer.current) throw new Error("편집기를 불러오는 중입니다.");
    return updateSelectedCard(await composer.current.flush());
  };
  /** Flushes the editor, then changes the card list. False when the text could not be read or another change is under way. */
  const changeCards = async (
    action: (cards: CardInput[]) => { cards: CardInput[]; selected: number },
  ) => {
    if (changing.current) return false;
    changing.current = true;
    setChangingCard(true);
    try {
      const value = await flush();
      const next = action(value.cards);
      change({ cards: next.cards });
      setSelected(next.selected);
      return true;
    } catch (error) {
      changing.current = false;
      showError(error);
      return false;
    } finally {
      setChangingCard(false);
    }
  };

  const leave = () => {
    if (busy) return;
    if (!dirty) {
      onClose();
      return;
    }
    showDialog(
      "편집을 마칠까요?",
      "작성 중인 내용을 임시 저장하거나 버릴 수 있습니다.",
      [
        { text: "계속 편집", style: "cancel" },
        {
          text: "변경 버리기",
          style: "destructive",
          onPress: () => { void attempt(() => discardAndLeave(onClose)); },
        },
        {
          text: "임시 저장 후 나가기",
          onPress: () => { void attempt(() => saveAndLeave(flush, onClose)); },
        },
      ],
    );
  };
  useEffect(() => {
    guard.current = leave;
    return () => {
      guard.current = null;
    };
  });

  /** Saves even when the set changed elsewhere. */
  const overwrite = () =>
    attempt(() =>
      saveSet(
        flush,
        (value) => store.saveSet(
          setId,
          {
            title: value.title,
            description: value.description,
            folderId: value.folderId,
          },
          value.cards,
        ),
        onSaved,
      ),
    );
  const save = async () => {
    if (changedElsewhere) {
      showDialog(
        "원본이 변경되었습니다",
        "최신 원본을 다시 불러오거나 아래의 변경 덮어쓰기 버튼으로 저장해 주세요.",
      );
      return;
    }
    await overwrite();
  };
  const reloadOriginal = () => {
    change({
      title: original?.title || "",
      description: original?.description || "",
      folderId: original?.folderId || null,
      cards: originalCards.length ? originalCards : [emptyCard()],
      savedAt: 0,
    });
    setSelected(0);
    setBaseline(fingerprint);
  };
  /** False when the stored draft could not be applied. */
  const restoreDraft = () => {
    const applied = applyRestore();
    if (applied) setSelected(0);
    return applied;
  };

  return {
    deleted: Boolean(setId && !original),
    changedElsewhere,
    draft, change, ready, busy, savedAt, draftError, composer, selected,
    storedDraft: restore, restoreDraft, discardStoredDraft: discardRestore, retryReadDraft: read,
    updateSelectedCard,
    selectCard: (index: number) => changeCards((cards) => ({ cards, selected: index })),
    addCard: () => changeCards((cards) => ({ cards: [...cards, emptyCard()], selected: cards.length })),
    insertCard: () => changeCards((cards) => ({
      cards: insertAfter(cards, selected, emptyCard()),
      selected: selected + 1,
    })),
    duplicateCard: () => changeCards((cards) => ({
      cards: insertAfter(cards, selected, { ...cards[selected], id: newCardId() }),
      selected: selected + 1,
    })),
    deleteCard: () => changeCards((cards) => ({
      cards: cards.filter((_, i) => i !== selected),
      selected: Math.max(0, selected - 1),
    })),
    cardsToOrder: () => draft.cards.map((c, index) => ({ ...c, id: orderKey(c, index) })),
    /** Puts the cards in the order of `ids`, from `cardsToOrder`, and keeps the same card selected. */
    reorderCards: (ids: string[]) => {
      const current = orderKey(draft.cards[selected], selected);
      change((value) => {
        const keyed = new Map(value.cards.map((c, index) => [orderKey(c, index), c]));
        return { cards: ids.flatMap((id) => keyed.get(id) ?? []) };
      });
      setSelected(Math.max(0, ids.indexOf(current)));
    },
    save, overwrite, reloadOriginal,
  };
}
export type SetEditorState = ReturnType<typeof useSetEditor>;
