import React from "react";
import { Button, Sheet, showDialog } from "./kit";

/** What can be done with the card in the set editor. Each action closes the sheet first. */
export function CardActionsSheet({ number, cardCount, busy, onOrder, onDuplicate, onInsert, onDelete, onClose }: {
  number: number;
  cardCount: number;
  busy: boolean;
  onOrder: () => void;
  onDuplicate: () => void;
  onInsert: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const closeThen = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <Sheet title={`카드 ${number} 관리`} onClose={onClose}>
      <Button
        title="카드 순서 변경"
        icon="arrow-up"
        tone="secondary"
        disabled={busy || cardCount < 2}
        onPress={closeThen(onOrder)}
      />
      <Button
        title="카드 복제"
        icon="copy"
        tone="secondary"
        disabled={busy}
        onPress={closeThen(onDuplicate)}
      />
      <Button
        title="이 뒤에 빈 카드 삽입"
        icon="insert"
        tone="secondary"
        disabled={busy}
        onPress={closeThen(onInsert)}
      />
      <Button
        title="카드 삭제"
        icon="trash"
        tone="danger"
        disabled={busy || cardCount <= 1}
        onPress={() =>
          showDialog("카드를 삭제할까요?", "세트를 저장하면 이 카드가 삭제됩니다.", [
            { text: "취소", style: "cancel" },
            { text: "삭제", style: "destructive", onPress: closeThen(onDelete) },
          ])
        }
      />
    </Sheet>
  );
}
