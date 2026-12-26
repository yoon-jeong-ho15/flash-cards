import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import type { QuizBuildProgress } from "@flashcards/types";
import { QuizBar } from "./QuizBar";
import { radius, surfaceBorder, useUI, useThemedStyles, type Palette } from "./theme";
import { Text } from "./Typography";
import { useReduceMotion } from "./useReduceMotion";

const CARD = { width: 132, height: 160 };
const CYCLE_MS = 1500;
/** The part of a cycle in which the cards move; they rest for the remainder. */
const MOVING = 0.6;
const turnThenRest = (t: number) => Easing.inOut(Easing.cubic)(Math.min(1, t / MOVING));

/** How a card looks at a depth of the pile: 0 is the front, 3 is hidden behind the rest. */
const pile = [0, 1, 2, 3].map((depth) => {
  const scale = 1 - 0.08 * depth;
  // Shrinking pulls the lower edge up, so move it back down and 8 more per depth: each card peeks out below the last.
  return { scale, translateY: 8 * depth + (CARD.height * (1 - scale)) / 2, opacity: [1, 0.7, 0.45, 0][depth] };
});

/** A pile of cards whose front card keeps moving to the back. `turn` runs from 0 to 1 per card. */
function CardPile({ turn }: { turn: Animated.Value }) {
  const styles = useThemedStyles(createStyles);
  const between = (from: number, to: number) => turn.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  const face = (
    <>
      <View style={[styles.line, styles.lineTitle]} />
      <View style={styles.line} />
      <View style={[styles.line, { width: "70%" }]} />
    </>
  );
  return (
    <View style={styles.pile}>
      {[3, 2, 1].map((depth) => {
        const from = pile[depth];
        const to = pile[depth - 1];
        return (
          <Animated.View
            key={depth}
            style={[
              styles.card,
              {
                opacity: between(from.opacity, to.opacity),
                transform: [{ translateY: between(from.translateY, to.translateY) }, { scale: between(from.scale, to.scale) }],
              },
            ]}
          >
            {face}
          </Animated.View>
        );
      })}
      <Animated.View
        style={[
          styles.card,
          {
            opacity: turn.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateX: between(0, CARD.width * 0.9) },
              { rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "10deg"] }) },
            ],
          },
        ]}
      >
        {face}
      </Animated.View>
    </View>
  );
}

/** Shown while a quiz's questions are made: how many are ready, and a way out. */
export function QuizLoading({ progress: { made, total }, onExit }: { progress: QuizBuildProgress; onExit: () => void }) {
  const { s } = useUI();
  const styles = useThemedStyles(createStyles);
  const reduceMotion = useReduceMotion();
  const appear = useRef(new Animated.Value(0)).current;
  const turn = useRef(new Animated.Value(0)).current;

  // Fades in a little late, so a short wait does not flash.
  useEffect(() => {
    Animated.timing(appear, { toValue: 1, delay: 150, duration: 200, useNativeDriver: true }).start();
  }, [appear]);
  // One native animation per loop: it keeps running while the JS thread is busy making questions.
  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.timing(turn, { toValue: 1, duration: CYCLE_MS, easing: turnThenRest, useNativeDriver: true }),
    );
    loop.start();
    return () => {
      loop.stop();
      turn.setValue(0);
    };
  }, [reduceMotion, turn]);

  return (
    <View style={{ flex: 1 }}>
      <QuizBar label="문제 준비" now={made} total={total} fraction={total ? made / total : 0} onExit={onExit} />
      <Animated.View style={[styles.body, { opacity: appear }]}>
        <CardPile turn={turn} />
        <View style={{ alignItems: "center", gap: 4 }}>
          <Text accessibilityLiveRegion="polite" style={[s.h2, { textAlign: "center" }]}>문제를 만들고 있어요</Text>
          {/* Keeps its line while the total is unknown, so nothing jumps. */}
          <Text style={[s.muted, styles.count]}>{total ? `${made.toLocaleString("ko-KR")} / ${total.toLocaleString("ko-KR")}` : " "}</Text>
        </View>
      </Animated.View>
    </View>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  // The bottom padding matches the bar above, which centers the pile on the screen.
  body: { flex: 1, alignItems: "center", justifyContent: "center", gap: 48, paddingHorizontal: 20, paddingBottom: 60 },
  pile: CARD,
  card: {
    ...StyleSheet.absoluteFill,
    padding: 18,
    gap: 10,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: surfaceBorder(colors),
    backgroundColor: colors.card,
  },
  line: { height: 8, borderRadius: radius.pill, backgroundColor: colors.track },
  lineTitle: { width: "45%", marginBottom: 6, backgroundColor: colors.accentBorder },
  count: { textAlign: "center", fontVariant: ["tabular-nums"] },
});
