import React from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useStore } from "../platform/runtime";
import { Icon } from "./Icon";
import { Sheet } from "./kit";
import { radius, space, useUI } from "./theme";
import { Text } from "./Typography";

/** Selectable folder list ("미분류" first), used inline in forms and inside FolderPicker. */
export function FolderOptions({
  value,
  onSelect,
  maxHeight,
}: {
  value: string | null;
  onSelect: (id: string | null) => void;
  maxHeight?: number;
}) {
  const { colors, s } = useUI();
  const { folders } = useStore();
  const options: Array<{ id: string | null; title: string }> = [{ id: null, title: "미분류" }, ...folders.filter((folder) => !folder.archivedAt || folder.id === value)];
  return (
    <ScrollView
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
      style={{ maxHeight, flexGrow: 0, borderRadius: radius.control, backgroundColor: colors.subtle }}
    >
      {options.map((option) => {
        const selected = value === option.id;
        return (
          <Pressable
            key={option.id ?? "none"}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onSelect(option.id)}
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
  );
}

export function FolderPicker({
  value,
  onSelect,
  onClose,
}: {
  value: string | null;
  onSelect: (id: string | null) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title="폴더 선택" onClose={onClose}>
      <View>
        <FolderOptions value={value} onSelect={onSelect} />
      </View>
    </Sheet>
  );
}
