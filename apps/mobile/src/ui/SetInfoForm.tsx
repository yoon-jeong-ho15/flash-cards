import React, { useState } from "react";
import { View } from "react-native";
import { store, useStore } from "../platform/runtime";
import { FolderOptions } from "./FolderPicker";
import { Button, Dialog, Field, showError } from "./kit";
import { space, useUI } from "./theme";
import { Text } from "./Typography";

/** Dialog for editing a set's title, description and folder (not its cards). */
export function SetInfoForm({ id, onClose }: { id: string; onClose: () => void }) {
  const { colors, s } = useUI();
  const { sets } = useStore();
  const original = sets.find((item) => item.id === id);
  const [title, setTitle] = useState(original?.title || "");
  const [description, setDescription] = useState(original?.description || "");
  const [folderId, setFolderId] = useState<string | null>(original?.folderId || null);
  const [busy, setBusy] = useState(false);

  return (
    <Dialog title="세트 정보 수정" onClose={onClose}>
      <Field label="세트 제목" value={title} onChangeText={setTitle} autoFocus maxLength={200} />
      <Field label="설명" value={description} onChangeText={setDescription} multiline />
      <View style={{ gap: space.sm }}>
        <Text style={[s.label, { color: colors.ink }]}>소속 폴더</Text>
        <FolderOptions value={folderId} onSelect={setFolderId} maxHeight={176} />
      </View>
      <Button
        title="저장"
        icon="save"
        busy={busy}
        onPress={() => {
          setBusy(true);
          void store
            .updateSetInfo(id, { title, description, folderId })
            .then(onClose)
            .catch(showError)
            .finally(() => setBusy(false));
        }}
      />
    </Dialog>
  );
}
