import React, { useState } from "react";
import { Pressable } from "react-native";
import type { Card } from "../core/types";
import { EditCard } from "./EditCard";
import { Icon } from "./Icon";
import { useUI } from "./theme";

/**
 * The pencil on an answered question. Give it the card id as `key`, so an open editor closes
 * rather than moving to the next question's card.
 */
export function QuizCardEdit({ card }: { card: Card }) {
  const { colors } = useUI();
  const [editing, setEditing] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="카드 내용 수정"
        onPress={() => setEditing(true)}
        // The negative margin keeps the row as high as its tag, so answering does not move the choices.
        style={{ width: 44, height: 44, marginVertical: -10, marginRight: -12, alignItems: "center", justifyContent: "center" }}
      >
        <Icon name="pencil" size={17} color={colors.icon} />
      </Pressable>
      {editing && <EditCard card={card} onClose={() => setEditing(false)} />}
    </>
  );
}
