import React, { useState } from "react";
import { Pressable, View } from "react-native";
import type { Draft } from "../core/types";
import { useStore } from "../platform/runtime";
import { FolderPicker } from "./FolderPicker";
import { Icon } from "./Icon";
import { Button, Field } from "./kit";
import { useUI } from "./theme";
import { Text } from "./Typography";

/** The title of the set being edited, with its description and folder folded away. */
export function SetDetailsFields({ draft, onChange }: {
  draft: Draft;
  onChange: (update: Partial<Draft>) => void;
}) {
  const { colors, s } = useUI();
  const { folders } = useStore();
  const [expanded, setExpanded] = useState(false);
  const [picker, setPicker] = useState(false);
  return (
    <View style={[s.box, { gap: 12 }]}>
      <Field
        label="학습 세트 제목"
        placeholder="예: 이번 주에 외울 영어 표현"
        value={draft.title}
        onChangeText={(title) => onChange({ title })}
        maxLength={200}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={[s.row, { minHeight: 44, justifyContent: "space-between" }]}
      >
        <Text style={[s.muted, { flex: 1 }]}>
          {expanded ? "상세 정보 접기" : "설명과 폴더 추가하기"}
        </Text>
        <Icon name={expanded ? "close" : "plus"} size={16} color={colors.icon} />
      </Pressable>
      {expanded && (
        <>
          <Field
            label="세트 설명"
            placeholder="어떤 내용을 배우는 세트인가요?"
            value={draft.description}
            onChangeText={(description) => onChange({ description })}
            multiline
          />
          <Button
            title={`폴더 · ${folders.find((f) => f.id === draft.folderId)?.title || "미분류"}`}
            icon="folder"
            tone="secondary"
            onPress={() => setPicker(true)}
          />
        </>
      )}
      {picker && (
        <FolderPicker
          value={draft.folderId}
          onClose={() => setPicker(false)}
          onSelect={(folderId) => {
            onChange({ folderId });
            setPicker(false);
          }}
        />
      )}
    </View>
  );
}
