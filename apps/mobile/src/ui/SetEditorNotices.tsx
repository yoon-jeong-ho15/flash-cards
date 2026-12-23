import React, { useState } from "react";
import { View } from "react-native";
import type { Draft } from "../core/types";
import { Button, NoticeDialog, attempt, showDialog } from "./kit";
import { useUI } from "./theme";
import { Text } from "./Typography";

/** Asks whether to continue a draft left from an earlier visit. */
export function StoredDraftNotice({ draft, onRestore, onDiscard, onClose }: {
  draft: Draft;
  /** False when the draft could not be applied. */
  onRestore: () => boolean;
  onDiscard: () => Promise<void>;
  onClose: () => void;
}) {
  // Bumping this re-asks the question when an answer could not be applied.
  const [askCount, setAskCount] = useState(0);
  const askAgain = () => setAskCount((n) => n + 1);
  return (
    <NoticeDialog
      key={askCount}
      title="작성 중이던 세트가 있어요"
      message={`${new Date(draft.savedAt).toLocaleString("ko-KR")}에 저장된 내용을 복원할까요?`}
      buttons={[
        // Closing (button, backdrop, back) leaves the draft stored and returns to the previous screen.
        { text: "닫기", style: "cancel", onPress: onClose },
        {
          text: "임시 저장본 버리기",
          style: "destructive",
          onPress: () => { void attempt(onDiscard).finally(askAgain); },
        },
        {
          text: "임시 저장본 복원",
          onPress: () => { if (!onRestore()) askAgain(); },
        },
      ]}
    />
  );
}

/** Shown when the set being edited changed on another screen or device. */
export function ChangedElsewhereNotice({ busy, onReload, onOverwrite }: {
  busy: boolean;
  onReload: () => void;
  onOverwrite: () => Promise<void>;
}) {
  const { s } = useUI();
  return (
    <View style={s.box}>
      <Text style={s.error}>
        다른 화면이나 기기에서 원본이 변경되었습니다.
      </Text>
      <Button
        title="최신 원본 다시 불러오기"
        icon="sync"
        tone="secondary"
        onPress={() =>
          showDialog("원본을 불러올까요?", "현재 편집 내용을 최신 원본으로 교체합니다.", [
            { text: "취소", style: "cancel" },
            { text: "불러오기", onPress: onReload },
          ])
        }
      />
      <Button
        title="변경 덮어쓰기"
        icon="save"
        tone="danger"
        busy={busy}
        onPress={() =>
          showDialog("내 편집 내용으로 덮어쓸까요?", "다른 기기의 카드 변경 내용을 대체할 수 있습니다.", [
            { text: "취소", style: "cancel" },
            { text: "저장", onPress: () => { void onOverwrite(); } },
          ])
        }
      />
    </View>
  );
}
