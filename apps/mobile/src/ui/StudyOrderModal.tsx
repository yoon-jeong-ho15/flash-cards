import React from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from './Icon';
import { Dialog } from './kit';
import { radius, useUI } from './theme';
import { Text } from './Typography';

const choices = [
  [false, 'layers', '정방향 학습', '카드를 등록된 순서대로 학습해요.'],
  [true, 'shuffle', '랜덤 학습', '카드를 무작위로 섞어서 학습해요.'],
] as const;

export function StudyOrderModal({ title, onClose, onChoose }: {
  title: string;
  onClose: () => void;
  onChoose: (shuffle: boolean) => void;
}) {
  const { colors, s } = useUI();
  return (
    <Dialog title="학습 순서 선택" onClose={onClose} closeButton maxWidth={400}>
      <View style={{ gap: 6 }}>
        <Text numberOfLines={3} style={[s.text, { fontWeight: '700' }]}>{title}</Text>
        <Text style={s.muted}>어떤 순서로 학습할까요?</Text>
      </View>
      <View style={{ gap: 10 }}>
        {choices.map(([shuffle, icon, label, description]) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={`${label}, ${description}`}
            onPress={() => onChoose(shuffle)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12,
              padding: 14, borderRadius: radius.card, borderWidth: 1,
              borderColor: pressed ? colors.primary : colors.border,
              backgroundColor: pressed ? colors.pale : colors.card })}
          >
            <View style={{ width: 40, height: 40, borderRadius: radius.control,
              backgroundColor: shuffle ? colors.pale : colors.subtle, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icon} size={22} color={shuffle ? colors.primary : colors.ink} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.h2}>{label}</Text>
              <Text style={[s.muted, { fontSize: 12, lineHeight: 18 }]}>{description}</Text>
            </View>
            <Icon name="chevron" size={16} color={colors.muted} />
          </Pressable>
        ))}
      </View>
    </Dialog>
  );
}
