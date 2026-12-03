import React, { useState } from "react";
import { store, useStore } from "../platform/runtime";
import { Pressable, View } from "react-native";
import { Icon } from "./Icon";
import { Button, Dialog, Field, Sheet, showError } from "./kit";
import { folderColors, folderIcons } from "./folderStyle";
import { space, useUI } from "./theme";
import { Text } from "./Typography";

const swatch = (selected: boolean, ring: string, bg: string, border: string, size = 32) => ({
  width: size,
  height: size,
  borderRadius: size / 2,
  alignItems: "center" as const,
  justifyContent: "center" as const,
  backgroundColor: bg,
  borderWidth: 2,
  borderColor: selected ? ring : border,
});

export function FolderForm({
  id,
  onClose,
  onSaved,
}: {
  id?: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const original = useStore().folders.find((f) => f.id === id);
  const [title, setTitle] = useState(original?.title || "");
  const [description, setDescription] = useState(original?.description || "");
  const [color, setColor] = useState<string | undefined>(original?.color);
  const [icon, setIcon] = useState<string | undefined>(original?.icon);
  const [busy, setBusy] = useState(false);
  const { colors, s } = useUI();
  const accent = folderColors.find((c) => c.key === color)?.hex;

  const save = () => {
    setBusy(true);
    void store
      .saveFolder(id, title, description, { color, icon })
      .then(onSaved)
      .catch(showError)
      .finally(() => setBusy(false));
  };

  const fields = (
    <>
      <Field
        label="폴더 제목"
        value={title}
        onChangeText={setTitle}
        autoFocus
        maxLength={200}
      />
      <Field
        label="설명"
        value={description}
        onChangeText={setDescription}
        multiline
      />
      <View style={{ gap: space.sm }}>
        <Text style={[s.label, { color: colors.ink }]}>폴더 색상</Text>
        <View style={[s.row, { gap: space.sm }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="기본 색상"
            accessibilityState={{ selected: !color }}
            onPress={() => setColor(undefined)}
            style={swatch(!color, colors.ink, colors.card, colors.border)}
          >
            <Icon name="close" size={14} color={colors.icon} />
          </Pressable>
          {folderColors.map((item) => (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: color === item.key }}
              onPress={() => setColor(item.key)}
              style={swatch(color === item.key, colors.ink, item.hex, "transparent")}
            >
              {color === item.key && <Icon name="check" size={14} color="#FFFFFF" />}
            </Pressable>
          ))}
        </View>
      </View>
      <View style={{ gap: space.sm }}>
        <Text style={[s.label, { color: colors.ink }]}>폴더 아이콘</Text>
        <View style={[s.row, { gap: space.sm }]}>
          {folderIcons.map((name) => {
            const selected = (icon || "folder") === name;
            return (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityLabel={`${name} 아이콘`}
                accessibilityState={{ selected }}
                onPress={() => setIcon(name === "folder" ? undefined : name)}
                style={swatch(selected, accent ?? colors.ink, selected ? colors.subtle : colors.card, colors.border, 40)}
              >
                <Icon name={name} size={18} color={selected ? accent ?? colors.ink : colors.icon} />
              </Pressable>
            );
          })}
        </View>
      </View>
    </>
  );

  if (!id) {
    return (
      <Sheet title="새 폴더" onClose={onClose}>
        {fields}
        <Button title="저장" icon="save" busy={busy} onPress={save} />
      </Sheet>
    );
  }

  return (
    <Dialog title="폴더 정보 수정" onClose={onClose}>
      {fields}
      <Button title="저장" icon="save" busy={busy} onPress={save} />
    </Dialog>
  );
}
