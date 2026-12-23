import React, { useEffect, useRef } from "react";
import { Pressable, ScrollView } from "react-native";
import { plainText } from "../core/content";
import type { CardInput } from "../core/types";
import { Icon } from "./Icon";
import { useUI } from "./theme";
import { Text } from "./Typography";

/** The numbered strip of cards in the set editor, ending in an add button. */
export function CardOutline({ cards, selected, disabled, onSelect, onAdd }: {
  cards: CardInput[];
  selected: number;
  disabled: boolean;
  onSelect: (index: number) => void;
  onAdd: () => void;
}) {
  const { colors } = useUI();
  const strip = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    strip.current?.scrollTo({
      x: Math.max(0, selected * 62 - 62),
      animated: true,
    });
  }, [selected]);
  return (
    <ScrollView
      ref={strip}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8 }}
      onContentSizeChange={() => {
        if (selected === cards.length - 1)
          strip.current?.scrollToEnd({ animated: true });
      }}
    >
      {cards.map((c, index) => (
        <Pressable
          key={c.id}
          accessibilityRole="button"
          accessibilityLabel={`카드 ${index + 1}, ${plainText(c.termRichText).slice(0, 20) || "새 카드"}`}
          accessibilityState={{ selected: index === selected, disabled }}
          disabled={disabled}
          onPress={() => onSelect(index)}
          style={{
            minWidth: 44,
            minHeight: 44,
            paddingHorizontal: 12,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: index === selected ? colors.primary : colors.border,
            backgroundColor: index === selected ? colors.pale : colors.card,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              fontSize: 15,
              fontWeight: "600",
              color: index === selected ? colors.primary : colors.muted,
            }}
          >
            {String(index + 1).padStart(2, "0")}
          </Text>
        </Pressable>
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="카드 추가"
        disabled={disabled}
        onPress={onAdd}
        style={{
          width: 44,
          minHeight: 44,
          borderRadius: 10,
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: colors.input,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="plus" size={20} />
      </Pressable>
    </ScrollView>
  );
}
