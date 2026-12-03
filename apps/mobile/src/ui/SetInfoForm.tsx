import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { store, useStore } from "../platform/runtime";
import { Icon } from "./Icon";
import { Button, Dialog, Field, showError } from "./kit";
import { radius, space, useUI } from "./theme";
import { Text } from "./Typography";

/** Dialog for editing a set's title, description and folder (not its cards). */
export function SetInfoForm({ id, onClose }: { id: string; onClose: () => void }) {
  const { colors, s } = useUI();
  const { sets, folders } = useStore();
  const original = sets.find((item) => item.id === id);
  const [title, setTitle] = useState(original?.title || "");
  const [description, setDescription] = useState(original?.description || "");
  const [folderId, setFolderId] = useState<string | null>(original?.folderId || null);
  const [busy, setBusy] = useState(false);
  const options: Array<{ id: string | null; title: string }> = [{ id: null, title: "미분류" }, ...folders];

  return (
    <Dialog title="세트 정보 수정" onClose={onClose}>
      <Field label="세트 제목" value={title} onChangeText={setTitle} autoFocus maxLength={200} />
      <Field label="설명" value={description} onChangeText={setDescription} multiline />
      <View style={{ gap: space.sm }}>
        <Text style={[s.label, { color: colors.ink }]}>소속 폴더</Text>
        <ScrollView
          nestedScrollEnabled
          style={{ maxHeight: 176, borderRadius: radius.control, backgroundColor: colors.subtle }}
        >
          {options.map((option) => {
            const selected = folderId === option.id;
            return (
              <Pressable
                key={option.id ?? "none"}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setFolderId(option.id)}
                style={({ pressed }) => ({
                  minHeight: 44,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: space.sm,
                  paddingHorizontal: space.md,
                  backgroundColor: pressed ? colors.track : "transparent",
                })}
              >
                <Icon name={selected ? "check" : "folder"} size={16} color={selected ? colors.primary : colors.icon} />
                <Text numberOfLines={1} style={[s.text, { flex: 1, fontWeight: selected ? "700" : "400" }]}>
                  {option.title}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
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
