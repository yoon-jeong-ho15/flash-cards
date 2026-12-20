import React, { useRef, useState } from "react";
import type { Card, CardInput } from "../core/types";
import { store } from "../platform/runtime";
import { CardComposer, type ComposerHandle } from "./CardComposer";
import { Button, Sheet, confirm, useBusyAction } from "./kit";

/** Edits one card without leaving the screen it is studied on. */
export function EditCard({ card, deletable = false, onClose }: { card: Card; deletable?: boolean; onClose: () => void }) {
  const [value, setValue] = useState<CardInput>(card);
  const [base] = useState(() => ({ contentVersion: card.contentVersion }));
  const [busy, run] = useBusyAction();
  const editor = useRef<ComposerHandle>(null);
  return (
    <Sheet title="학습 중 카드 수정" onClose={onClose}>
      <CardComposer ref={editor} card={value} onChange={setValue} />
      <Button
        title="수정 저장"
        icon="save"
        busy={busy}
        onPress={() => {
          void run(async () => {
            if (!editor.current) throw new Error("편집기를 불러오는 중입니다.");
            // Content only: the card's memory may have been updated since the editor opened.
            const { termRichText, definitionRichText, frontImageUrl, backImageUrl, imageUrl } = await editor.current.flush();
            await store.updateCard(card.id, { termRichText, definitionRichText, frontImageUrl, backImageUrl, imageUrl }, base);
            onClose();
          });
        }}
      />
      {deletable && (
        <Button
          title="카드 삭제"
          icon="trash"
          tone="danger"
          disabled={busy}
          onPress={() =>
            confirm(
              "현재 카드를 삭제할까요?",
              "세트에서도 이 카드가 삭제됩니다.",
              async () => {
                await store.deleteCard(card.id);
                onClose();
              },
            )
          }
        />
      )}
    </Sheet>
  );
}
