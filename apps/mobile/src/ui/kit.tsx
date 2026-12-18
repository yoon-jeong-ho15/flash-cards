import { store, useStore } from '../platform/runtime';
import { Text, TextInput } from './Typography';
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View, type PressableProps, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from "react-native-safe-area-context";

import {
  RECALL_LEVEL_LABEL,
  recallLevel,
  recallLevelOfAverage,
  recallPercent,
  recallSummary,
  recallTone,
  type MemoryCard,
  type RecallLevel,
  type RecallTally,
} from "@flashcards/types";
import { Icon, type IconName } from "./Icon";
import { radius, space, useUI, type Palette } from "./theme";
export { colors, s, useUI } from "./theme";
/** Pressable that springs down slightly while held, the shared touch feedback for tappable surfaces. */
export function PressableScale({
  children,
  style,
  scaleTo = 0.97,
  disabled,
  onPressIn,
  onPressOut,
  ...props
}: Omit<PressableProps, "style" | "children"> & {
  children: React.ReactNode | ((state: { pressed: boolean }) => React.ReactNode);
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
  scaleTo?: number;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const spring = (toValue: number) =>
    Animated.spring(scale, { toValue, useNativeDriver: true, speed: 40, bounciness: 4 }).start();
  return (
    <Pressable
      {...props}
      disabled={disabled}
      onPressIn={(event) => { if (!disabled) spring(scaleTo); onPressIn?.(event); }}
      onPressOut={(event) => { spring(1); onPressOut?.(event); }}
    >
      {(state) => (
        <Animated.View style={[typeof style === "function" ? style(state) : style, { transform: [{ scale }] }]}>
          {typeof children === "function" ? children(state) : children}
        </Animated.View>
      )}
    </Pressable>
  );
}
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
/** Text and background colors for a recall level: red forgetting, yellow fading, green remembered, gray new. */
export function recallColors(colors: Palette, level: RecallLevel) {
  return {
    neutral: { color: colors.muted, background: colors.subtle },
    red: { color: colors.red, background: colors.dangerBg },
    yellow: { color: colors.caution, background: colors.cautionBg },
    green: { color: colors.success, background: colors.successBg },
  }[recallTone(level)];
}
/** Colors for a set's tally (gray when it has no rated cards). */
export const tallyColors = (colors: Palette, tally: RecallTally) => recallColors(colors, recallLevelOfAverage(tally.average));
export function Progress({
  tally,
  compact = false,
}: {
  tally: RecallTally;
  compact?: boolean;
}) {
  const { colors, s } = useUI();
  const percent = tally.average === undefined ? 0 : Math.min(100, Math.max(0, Math.round(tally.average)));
  const tone = tallyColors(colors, tally);
  const summary = recallSummary(tally);
  return (
    <View style={{ gap: 8 }}>
      {!compact && (
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <Text style={s.muted}>평균 기억 확률</Text>
          <Text style={[s.label, { color: tone.color }]}>{summary}</Text>
        </View>
      )}
      <View
        accessibilityRole="progressbar"
        accessibilityLabel="기억 확률"
        accessibilityValue={{
          min: 0,
          max: 100,
          now: percent,
          text: summary,
        }}
        style={{
          height: 6,
          borderRadius: radius.pill,
          backgroundColor: colors.track,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            height: 6,
            borderRadius: radius.pill,
            width: `${percent}%`,
            backgroundColor: tone.color,
          }}
        />
      </View>
    </View>
  );
}
/** A card's recall as a pill: `기억 확률 N%`, or `새 카드` before its first quiz answer. */
export function RecallBadge({ card, now }: { card: MemoryCard; now: number }) {
  const { colors, s } = useUI();
  const percent = recallPercent(card, now);
  const label = percent === undefined ? RECALL_LEVEL_LABEL.new : `기억 확률 ${percent}%`;
  const { color, background } = recallColors(colors, recallLevel(card, now));
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{ alignSelf: "flex-start", paddingHorizontal: space.sm, paddingVertical: space.xxs, borderRadius: radius.pill, backgroundColor: background }}
    >
      <Text style={[s.caption, { color, fontWeight: "600" }]}>{label}</Text>
    </View>
  );
}
export function ProgressRing({ percent }: { percent: number }) {
  const { colors, s } = useUI();
  return (
    <View
      accessible
      accessibilityLabel={`전체 달성률 ${percent}%`}
      style={{
        width: 80,
        height: 80,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {Array.from({ length: 100 }, (_, i) => {
        const angle = (i * Math.PI) / 50 - Math.PI / 2;
        return (
          <View
            key={i}
            style={{
              position: "absolute",
              left: 39 + Math.cos(angle) * 36.5,
              top: 36.5 + Math.sin(angle) * 36.5,
              width: 2.5,
              height: 7,
              backgroundColor: i < percent ? colors.success : colors.track,
              transform: [{ rotate: `${i * 3.6}deg` }],
            }}
          />
        );
      })}
      <Text style={s.h2}>
        {percent}
        <Text style={s.muted}>%</Text>
      </Text>
    </View>
  );
}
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
        <Pressable
          accessibilityLabel="닫기"
          onPress={onClose}
          style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: "center", padding: space.lg }}
        >
          <Pressable
            onPress={() => {}}
            accessibilityViewIsModal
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
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
/* ---- Alert / confirm modals (replaces the OS-native Alert.alert) ---- */
export type DialogButton = {
  text: string;
  style?: "default" | "cancel" | "destructive";
  onPress?: () => void;
};
type DialogRequest = { id: number; title: string; message?: string; buttons: DialogButton[]; tone: "info" | "danger" | "ask"; };
let dialogQueue: DialogRequest[] = [];
let dialogId = 0;
const dialogListeners = new Set<() => void>();
const emitDialogs = () => dialogListeners.forEach((listener) => listener());
/** Drop-in for Alert.alert: shows a themed modal; the host is mounted once in <DialogHost />. */
export function showDialog(title: string, message?: string, buttons?: DialogButton[]) {
  const list = buttons?.length ? buttons : [{ text: "확인" }];
  const tone = list.some((button) => button.style === "destructive")
    ? "danger"
    : list.length > 1 ? "ask" : "info";
  dialogQueue = [...dialogQueue, { id: ++dialogId, title, message, buttons: list, tone }];
  emitDialogs();
}
/** A blank page that asks its question in a modal instead; shown when a screen cannot continue (missing data, draft to resume). */
export function NoticeDialog({ title, message, buttons }: { title: string; message?: string; buttons: DialogButton[] }) {
  const { s } = useUI();
  const latest = useRef(buttons);
  latest.current = buttons;
  useEffect(() => {
    showDialog(
      title,
      message,
      buttons.map((button, index) => ({ ...button, onPress: () => latest.current[index]?.onPress?.() })),
    );
    // Asked once per mount; a remount (new key) asks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <View style={s.page} />;
}
export function DialogHost() {
  const { colors, s, shadow } = useUI();
  const [, rerender] = useState(0);
  useEffect(() => {
    const listener = () => rerender((n) => n + 1);
    dialogListeners.add(listener);
    return () => {
      dialogListeners.delete(listener);
    };
  }, []);
  const request = dialogQueue[0];
  if (!request) return null;
  const run = (button?: DialogButton) => {
    dialogQueue = dialogQueue.filter((item) => item.id !== request.id);
    emitDialogs();
    button?.onPress?.();
  };
  const cancel = request.buttons.find((button) => button.style === "cancel");
  const dismiss = () => { run(cancel ?? (request.buttons.length === 1 ? request.buttons[0] : undefined)); };
  const dangerous = request.tone === "danger";
  const accent = dangerous ? colors.red : colors.primary;
  const tone = (button: DialogButton): "primary" | "secondary" | "danger" =>
    button.style === "cancel" ? "secondary" : button.style === "destructive" ? "danger" : "primary";
  const horizontal = request.buttons.length === 2;
  return (
    <Modal key={request.id} visible transparent animationType="fade" onRequestClose={dismiss} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: "center", padding: space.xl }}>
        <Pressable accessibilityLabel="닫기" onPress={dismiss} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
        <View
          accessibilityViewIsModal
          accessibilityRole="alert"
          style={{
            backgroundColor: colors.bg,
            borderRadius: radius.card,
            padding: space.lg,
            gap: space.lg,
            alignSelf: "center",
            width: "100%",
            maxWidth: 360,
            boxShadow: shadow.raised,
          }}
        >
          <View style={{ alignItems: "center", gap: space.sm }}>
            <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: dangerous ? colors.dangerBg : colors.tint }}>
              <Icon name={dangerous ? "alert" : request.tone === "ask" ? "help" : "info"} size={24} color={accent} />
            </View>
            <Text accessibilityRole="header" style={[s.h2, { textAlign: "center" }]}>{request.title}</Text>
            {!!request.message && <Text style={[s.muted, { textAlign: "center", fontSize: 14, lineHeight: 21 }]}>{request.message}</Text>}
          </View>
          <View style={{ flexDirection: horizontal ? "row" : "column-reverse", gap: space.sm }}>
            {request.buttons.map((button, index) => (
              <View key={index} style={{ flex: horizontal ? 1 : undefined }}>
                <Button title={button.text} tone={tone(button)} onPress={() => run(button)} />
              </View>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}
export const showError = (error: unknown) =>
  showDialog(
    "작업을 완료하지 못했어요",
    error instanceof Error ? error.message : String(error),
  );
export async function attempt(action: () => Promise<unknown>) {
  try {
    await action();
  } catch (error) {
    showError(error);
  }
}
/** Busy state for a button action: errors are shown with showError and busy clears when it settles. */
export function useBusyAction() {
  const [busy, setBusy] = useState(false);
  const run = (action: () => Promise<unknown>) => {
    setBusy(true);
    return attempt(action).finally(() => setBusy(false));
  };
  return [busy, run] as const;
}
export const confirm = (
  title: string,
  detail: string,
  action: () => Promise<unknown>,
) =>
  showDialog(title, detail, [
    { text: "취소", style: "cancel" },
    {
      text: "확인",
      style: "destructive",
      onPress: () => {
        void attempt(action);
      },
    },
  ]);
const ImageContext = createContext<(url: string) => void>(() => {});
export const useImage = () => useContext(ImageContext);
export function ImageProvider({ children }: { children: React.ReactNode }) {
  const { colors, s } = useUI();
  useStore();
  const [url, setURL] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  return (
    <ImageContext.Provider
      value={(value) => {
        if (/^(https:\/\/|data:image\/)/i.test(value)) {
          setURL(value);
          setZoom(1);
        }
      }}
    >
      {children}
      {url && (
        <Modal animationType="fade" onRequestClose={() => setURL(null)}>
          <SafeAreaView style={{ flex: 1, backgroundColor: "#09090B" }}>
            <View style={[s.row, { padding: 16, justifyContent: "flex-end" }]}>
              <Button
                title="축소"
                icon="zoomOut"
                disabled={zoom <= 1}
                tone="secondary"
                onPress={() => setZoom(Math.max(1, zoom - 0.5))}
              />
              <Button
                title="확대"
                icon="zoomIn"
                disabled={zoom >= 3}
                tone="secondary"
                onPress={() => setZoom(Math.min(3, zoom + 0.5))}
              />
              <Button title="닫기" icon="close" onPress={() => setURL(null)} />
            </View>
            <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }}>
              <ScrollView
                contentContainerStyle={{
                  flexGrow: 1,
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Image
                  accessibilityLabel="첨부 이미지 확대 보기"
                  source={{ uri: store.resolveImage(url) }}
                  resizeMode="contain"
                  style={{ width: 360 * zoom, height: 580 * zoom }}
                />
              </ScrollView>
            </ScrollView>
          </SafeAreaView>
        </Modal>
      )}
    </ImageContext.Provider>
  );
}
export function Attachment({ url }: { url?: string }) {
  useStore();
  const open = useImage();
  return url ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="첨부 이미지 확대"
      onPress={() => open(url)}
    >
      <Image
        source={{ uri: store.resolveImage(url) }}
        accessibilityLabel="첨부 이미지"
        resizeMode="contain"
        style={{ height: 180, width: "100%", borderRadius: radius.control }}
      />
    </Pressable>
  ) : null;
}
