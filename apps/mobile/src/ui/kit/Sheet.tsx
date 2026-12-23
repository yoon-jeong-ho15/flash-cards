import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '../Icon';
import { radius, space, useUI } from '../theme';
import { Text } from '../Typography';

export function Sheet({
  title,
  children,
  onClose,
  scrollable = true,
  footer,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  scrollable?: boolean;
  footer?: React.ReactNode;
}) {
  const { colors, s } = useUI();
  return (
    <Modal
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <View
          style={{
            paddingHorizontal: space.lg,
            paddingTop: space.md,
            paddingBottom: space.xs,
            flexDirection: "row",
            alignItems: "center",
            gap: space.md,
            backgroundColor: colors.bg,
          }}
        >
          <Text accessibilityRole="header" numberOfLines={2} style={[s.title, { flex: 1, fontSize: 20, lineHeight: 28 }]}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="닫기" onPress={onClose}
            style={({ pressed }) => ({ width: 40, height: 40, borderRadius: radius.pill, backgroundColor: pressed ? colors.track : colors.subtle, alignItems: "center", justifyContent: "center" })}>
            <Icon name="close" size={20} color={colors.icon} />
          </Pressable>
        </View>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          {scrollable ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={s.page}
            >
              {children}
            </ScrollView>
          ) : <View style={{ flex: 1 }}>{children}</View>}
          {footer && <View style={s.dock}>{footer}</View>}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
