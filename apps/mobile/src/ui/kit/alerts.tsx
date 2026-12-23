import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Icon } from '../Icon';
import { radius, space, useUI } from '../theme';
import { Text } from '../Typography';
import { Button } from './Button';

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
