import React from "react";
import { Pressable } from "react-native";
import { radius, useUI } from "./theme";
import { Icon } from "./Icon";

/** Goes back to the question before, for example to edit its card after moving on too soon. */
export function PreviousQuestionButton({ disabled, onPress }: { disabled: boolean; onPress: () => void }) {
  const { colors } = useUI();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="이전 문제"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 48,
        minHeight: 48,
        borderRadius: radius.control,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? colors.pale : colors.tint,
        opacity: disabled ? 0.45 : 1,
      })}
    >
      <Icon name="back" size={18} color={colors.primary} />
    </Pressable>
  );
}
