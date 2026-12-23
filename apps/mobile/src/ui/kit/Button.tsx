import React from 'react';
import { ActivityIndicator } from 'react-native';
import { Icon, type IconName } from '../Icon';
import { radius, space, useUI } from '../theme';
import { Text } from '../Typography';
import { PressableScale } from './PressableScale';

export function Button({
  title,
  onPress,
  tone = "primary",
  disabled = false,
  busy = false,
  icon,
  iconPosition = "start",
}: {
  title: string;
  onPress: () => void;
  tone?: "primary" | "secondary" | "danger" | "success";
  disabled?: boolean;
  busy?: boolean;
  icon?: IconName;
  iconPosition?: "start" | "end";
}) {
  const { colors, shadow } = useUI();
  const fgColor = tone === "primary"
    ? colors.onPrimary
    : tone === "success"
      ? colors.onSuccess
      : tone === "danger"
        ? colors.red
        : colors.primary;
  const background = (pressed: boolean) =>
    tone === "primary"
      ? pressed ? colors.primaryPressed : colors.primary
      : tone === "success"
        ? colors.success
        : tone === "danger"
          ? colors.dangerBg
          : pressed ? colors.pale : colors.tint;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 48,
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
        borderRadius: radius.control,
        flexDirection: "row",
        gap: space.sm,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled || busy ? 0.45 : 1,
        boxShadow: tone === "primary" || tone === "success" ? shadow.low : undefined,
        backgroundColor: background(pressed),
      })}
    >
      {busy ? (
        <ActivityIndicator color={fgColor} />
      ) : (
        <>
          {icon && iconPosition === "start" && <Icon name={icon} size={18} color={fgColor} />}
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ flexShrink: 1, color: fgColor, fontWeight: "700", fontSize: 15, textAlign: "center" }}>
            {title}
          </Text>
          {icon && iconPosition === "end" && <Icon name={icon} size={18} color={fgColor} />}
        </>
      )}
    </PressableScale>
  );
}
