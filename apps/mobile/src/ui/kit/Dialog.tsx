import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { Icon } from '../Icon';
import { radius, space, useUI } from '../theme';
import { Text } from '../Typography';

/** Centered modal dialog over a dimmed backdrop; tapping outside closes it. */
export function Dialog({
  title,
  children,
  onClose,
  closeButton = false,
  maxWidth,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  /** Shows an explicit close (X) button next to the title. */
  closeButton?: boolean;
  maxWidth?: number;
}) {
  const { colors, s } = useUI();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: "center", padding: space.lg }}>
          {/* Beside the dialog, not around it: iOS reads a pressable as one button and hides everything in it. */}
          <Pressable accessibilityRole="button" accessibilityLabel="닫기" onPress={onClose}
            style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
          <View
            accessibilityViewIsModal
            onAccessibilityEscape={onClose}
            style={{ backgroundColor: colors.bg, borderRadius: radius.card, padding: space.lg, gap: space.md, maxHeight: "100%",
              width: "100%", maxWidth, alignSelf: "center" }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              <Text accessibilityRole="header" style={[s.h2, { flex: 1 }]}>{title}</Text>
              {closeButton && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="닫기"
                  onPress={onClose}
                  style={({ pressed }) => ({ width: 44, height: 44, marginVertical: -space.sm, borderRadius: radius.control,
                    alignItems: "center", justifyContent: "center", backgroundColor: pressed ? colors.subtle : "transparent" })}
                >
                  <Icon name="close" size={20} color={colors.muted} />
                </Pressable>
              )}
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: space.md }}>
              {children}
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
