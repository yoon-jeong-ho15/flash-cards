import React from "react";
import { StyleSheet, View } from "react-native";
import type { Card } from "../core/types";
import { CardPreview } from "./CardPreview";
import { Attachment } from "./kit";
import { QuizCardEdit } from "./QuizCardEdit";
import { useUI, useThemedStyles, type Palette } from "./theme";
import { Text } from "./Typography";

interface QuizQuestionCardProps {
  card: Card;
  /** The side shown as the question. */
  side: "front" | "back";
  /** An answered question's card can be edited; before that, editing would show the answer. */
  answered: boolean;
  /** How many items to pick, shown next to the tag. */
  itemCount?: number;
  /** How many times the card was forgotten, shown next to the tag. */
  lapses?: number;
}

/** The question of a quiz: one side of the card. */
export function QuizQuestionCard({ card, side, answered, itemCount, lapses }: QuizQuestionCardProps) {
  const { s } = useUI();
  const styles = useThemedStyles(createStyles);
  const isFront = side === "front";
  return (
    <View
      accessibilityLabel={itemCount === undefined ? "문제" : `문제, 항목 ${itemCount}개`}
      style={[styles.question, isFront ? styles.front : styles.back]}
    >
      <View style={[s.row, { flexWrap: "nowrap", justifyContent: "space-between" }]}>
        <Text style={[styles.tag, isFront ? styles.frontTag : styles.backTag]}>{isFront ? "앞면" : "뜻"}</Text>
        <View style={[s.row, { flexWrap: "nowrap" }]}>
          {itemCount !== undefined && <Text style={styles.count}>({itemCount})</Text>}
          {lapses !== undefined && <Text style={s.label}>{lapses}번 잊음</Text>}
          {answered && <QuizCardEdit key={card.id} card={card} />}
        </View>
      </View>
      <Attachment url={isFront ? card.frontImageUrl : card.backImageUrl || card.imageUrl} />
      <CardPreview html={isFront ? card.termRichText : card.definitionRichText} />
    </View>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  question: {
    backgroundColor: colors.card,
    borderRadius: 28,
    padding: 22,
    gap: 12,
    boxShadow: `0px 16px 40px ${colors.shadowSoft}`,
  },
  front: { minHeight: 120 },
  back: { minHeight: 140 },
  tag: {
    alignSelf: "flex-start",
    borderRadius: 9,
    overflow: "hidden",
    paddingHorizontal: 13,
    paddingVertical: 6,
    fontSize: 11,
    fontWeight: "700",
  },
  frontTag: { color: colors.primary, backgroundColor: colors.pale },
  backTag: { color: colors.success, backgroundColor: colors.successBg },
  count: {
    borderRadius: 99,
    overflow: "hidden",
    paddingHorizontal: 12,
    paddingVertical: 4,
    fontSize: 13,
    fontWeight: "700",
    color: colors.card,
    backgroundColor: colors.ink,
  },
});
