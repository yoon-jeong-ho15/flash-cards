import React, { useState } from 'react';
import { Modal, Pressable, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../Icon';
import { radius, space, useUI } from '../theme';
import { Text, TextInput } from '../Typography';
import { Button } from './Button';

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const { colors, s } = useUI();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      <Text style={[s.label, { color: colors.ink }]}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        accessibilityLabel={label}
        {...props}
        onFocus={(event) => { setFocused(true); props.onFocus?.(event); }}
        onBlur={(event) => { setFocused(false); props.onBlur?.(event); }}
        style={[
          s.input,
          props.multiline && { minHeight: 80, textAlignVertical: "top" },
          props.style,
          focused && { borderColor: colors.primary, backgroundColor: colors.card, boxShadow: `0px 0px 0px 4px ${colors.ring}` },
        ]}
      />
    </View>
  );
}
export function Chips<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<[T, string]>;
  onChange: (value: T) => void;
}) {
  const { colors, s } = useUI();
  return (
    <View style={[s.row, { gap: space.xs, padding: space.xs, borderRadius: radius.pill, backgroundColor: colors.subtle, alignSelf: "flex-start", maxWidth: "100%" }]}>
      {options.map(([key, label]) => (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityState={{ selected: value === key }}
          onPress={() => onChange(key)}
          style={({ pressed }) => ({
            minHeight: 40,
            flexShrink: 1,
            paddingHorizontal: space.md,
            paddingVertical: space.sm,
            justifyContent: "center",
            borderRadius: radius.pill,
            backgroundColor: key === value ? colors.card : "transparent",
            boxShadow: key === value ? `0px 1px 3px ${colors.shadow}` : undefined,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            style={{
              fontSize: 13,
              fontWeight: key === value ? "700" : "600",
              color: key === value ? colors.ink : colors.muted,
            }}
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<[T, string]>;
  onChange: (value: T) => void;
}) {
  const { colors, s } = useUI();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${options.find(([key]) => key === value)?.[1]}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        style={[
          s.input,
          {
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          },
        ]}
      >
        <Text numberOfLines={1} style={[s.muted, { color: colors.ink, flexShrink: 1 }]}>
          {options.find(([key]) => key === value)?.[1]}
        </Text>
        <Icon name="chevron-down" size={16} color={colors.icon} />
      </Pressable>
      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: colors.overlay,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="선택 닫기"
            onPress={() => setOpen(false)}
            style={{ flex: 1 }}
          />
          <SafeAreaView
            edges={["bottom"]}
            style={{
              backgroundColor: colors.card,
              borderTopLeftRadius: radius.sheet,
              borderTopRightRadius: radius.sheet,
              padding: 20,
              gap: 8,
            }}
          >
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: colors.input, alignSelf: "center", marginBottom: 12 }} />
            <Text style={[s.h2, { marginBottom: 12 }]}>{label}</Text>
            {options.map(([key, title]) => (
              <Pressable
                key={key}
                accessibilityRole="radio"
                accessibilityState={{ checked: key === value }}
                onPress={() => {
                  onChange(key);
                  setOpen(false);
                }}
                style={{
                  padding: space.lg,
                  borderRadius: radius.control,
                  backgroundColor: key === value ? colors.pale : colors.card,
                }}
              >
                <View
                  style={[
                    s.row,
                    { flexWrap: "nowrap", justifyContent: "space-between" },
                  ]}
                >
                  <Text
                    style={[
                      s.text,
                      {
                        flex: 1,
                        color: key === value ? colors.primary : colors.ink,
                      },
                    ]}
                  >
                    {title}
                  </Text>
                  {key === value && <Icon name="check" size={18} color={colors.primary} />}
                </View>
              </Pressable>
            ))}
            <Button
              title="닫기"
              icon="close"
              tone="secondary"
              onPress={() => setOpen(false)}
            />
          </SafeAreaView>
        </View>
      </Modal>
    </>
  );
}
