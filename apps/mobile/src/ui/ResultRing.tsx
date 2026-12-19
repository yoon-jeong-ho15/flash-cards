import React from "react";
import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { Text } from "./Typography";
import { useUI } from "./theme";

export function ResultRing({ percent, label, caption = "기억", stroke }: { percent: number; label: string; caption?: string; stroke?: string }) {
  const { colors, s } = useUI();
  const r = 54;
  const circumference = 2 * Math.PI * r;
  return (
    <View
      accessible
      accessibilityLabel={`${caption === "기억" ? "기억한 카드" : caption} ${label}, ${percent}%`}
      style={{ width: 132, height: 132, alignItems: "center", justifyContent: "center" }}
    >
      <Svg width={132} height={132} viewBox="0 0 132 132" style={{ position: "absolute" }}>
        <Circle cx={66} cy={66} r={r} fill="none" stroke={colors.track} strokeWidth={12} />
        {percent > 0 && (
          <Circle
            cx={66}
            cy={66}
            r={r}
            fill="none"
            stroke={stroke ?? colors.success}
            strokeWidth={12}
            strokeLinecap="round"
            strokeDasharray={`${(circumference * percent) / 100} ${circumference}`}
            transform="rotate(-90 66 66)"
          />
        )}
      </Svg>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={[s.title, { fontSize: 28, maxWidth: 88, textAlign: "center" }]}>{label}</Text>
      <Text style={s.caption}>{caption}</Text>
    </View>
  );
}
