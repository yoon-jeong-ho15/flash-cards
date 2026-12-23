import React from 'react';
import { View } from 'react-native';
import { Icon } from '../Icon';
import { radius, space, useUI } from '../theme';
import { Text } from '../Typography';

export function Empty({
  title = "아직 자료가 없어요",
  detail = "새로운 학습 자료를 추가해 보세요.",
}: {
  title?: string;
  detail?: string;
}) {
  const { colors, s } = useUI();
  return (
    <View
      style={[s.box, { paddingVertical: space.xxxl, alignItems: "center", gap: space.sm, boxShadow: "none", backgroundColor: colors.subtle, borderColor: "transparent" }]}
    >
      <View
        style={{
          width: 56,
          height: 56,
          backgroundColor: colors.card,
          borderRadius: radius.card,
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 4,
        }}
      ><Icon name="layers" size={26} color={colors.primary} /></View>
      <Text style={[s.h2, { textAlign: "center" }]}>{title}</Text>
      <Text style={[s.muted, { textAlign: "center" }]}>{detail}</Text>
    </View>
  );
}
