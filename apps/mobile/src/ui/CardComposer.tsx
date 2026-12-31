import { useUI } from './theme';
import { Text } from './Typography';
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { View } from "react-native";
import type { CardInput } from "../core/types";
import { RichText, type RichTextHandle } from "../editor/RichText";
import { chooseImage } from "../platform/images";
import { store } from "../platform/runtime";
import { Attachment, Button, showDialog, showError, useImage } from "./kit";

export interface ComposerHandle {
  flush(): Promise<CardInput>;
}

/** Whether the picture has neither a file nor a remote address. Looks again when `picks` changes: the same picture may be back. */
function useMissingImage(url: string | undefined, picks: number): boolean {
  const [missing, setMissing] = useState<string>();
  useEffect(() => {
    if (!url) return;
    let current = true;
    store.loadImage(url)
      .then((data) => data === null, () => false) // a failed read does not mean it is gone
      .then((gone) => { if (current) setMissing(gone ? url : undefined); });
    return () => { current = false; };
  }, [url, picks]);
  return Boolean(url) && missing === url;
}

export const CardComposer = forwardRef<
  ComposerHandle,
  { card: CardInput; onChange: (card: CardInput) => void }
>(function CardComposer({ card, onChange }, ref) {
  const { colors, s } = useUI();
  const [busy, setBusy] = useState(false);
  const [picks, setPicks] = useState(0);
  const frontEditor = useRef<RichTextHandle>(null);
  const backEditor = useRef<RichTextHandle>(null);
  const current = useRef(card);
  current.current = card;
  const openImage = useImage();
  const backImage = card.backImageUrl || card.imageUrl;
  const missingFront = useMissingImage(card.frontImageUrl, picks);
  const missingBack = useMissingImage(backImage, picks);

  const update = (updates: Partial<CardInput>) => {
    const next = { ...current.current, ...updates };
    current.current = next;
    onChange(next);
  };

  const flush = async () => {
    if (busy) throw new Error("이미지 처리가 끝난 뒤 다시 시도해 주세요.");
    const [frontHtml, backHtml] = await Promise.all([
      frontEditor.current?.getHTML() ?? Promise.resolve(current.current.termRichText),
      backEditor.current?.getHTML() ?? Promise.resolve(current.current.definitionRichText),
    ]);
    const next = {
      ...current.current,
      termRichText: frontHtml,
      definitionRichText: backHtml,
    };
    current.current = next;
    onChange(next);
    return next;
  };

  useImperativeHandle(ref, () => ({ flush }), [busy]);

  const attach = (targetSide: "front" | "back", inline: boolean) =>
    showDialog("사진 추가", "이미지를 가져올 방법을 선택하세요.", [
      { text: "취소", style: "cancel" },
      ...[false, true].map((camera) => ({
        text: camera ? "카메라" : "사진 보관함",
        onPress: () => {
          setBusy(true);
          const targetEditor = targetSide === "front" ? frontEditor : backEditor;
          const imageField = targetSide === "front" ? "frontImageUrl" : "backImageUrl";
          void chooseImage(camera)
            .then((url) => {
              if (!url) return;
              setPicks((count) => count + 1);
              if (inline) targetEditor.current?.insertImage(url);
              else
                update({
                  [imageField]: url,
                  ...(targetSide === "back" ? { imageUrl: url } : {}),
                });
            })
            .catch(showError)
            .finally(() => setBusy(false));
        },
      })),
    ]);

  const sides = {
    front: {
      title: "질문 (앞면)",
      dot: colors.primary,
      label: "카드 앞면",
      html: card.termRichText,
      editor: frontEditor,
      htmlField: "termRichText",
      image: card.frontImageUrl,
      missing: missingFront,
      attachTitle: "질문 사진",
      clear: { frontImageUrl: undefined },
    },
    back: {
      title: "답변 (뒷면)",
      dot: colors.success,
      label: "카드 뒷면",
      html: card.definitionRichText,
      editor: backEditor,
      htmlField: "definitionRichText",
      image: backImage,
      missing: missingBack,
      attachTitle: "답변 사진",
      clear: { backImageUrl: undefined, imageUrl: undefined },
    },
  } as const;
  const section = (side: "front" | "back") => {
    const config = sides[side];
    return (
      <View style={{ gap: 8 }}>
        <View style={[s.row, { gap: 6 }]}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: config.dot }} />
          <Text style={[s.label, { color: colors.ink }]}>{config.title}</Text>
        </View>
        <View style={{ borderRadius: 10, overflow: "hidden", borderWidth: 1, borderColor: colors.border }}>
          <RichText
            ref={config.editor}
            html={config.html}
            side={side}
            editable
            label={config.label}
            onChange={(html) => update({ [config.htmlField]: html })}
            onImage={openImage}
            onPickImage={() => attach(side, true)}
          />
        </View>
        {config.missing ? <Text style={s.error}>사진 원본을 찾을 수 없습니다</Text> : <Attachment url={config.image} />}
        <View style={s.row}>
          <View style={{ flexGrow: 1, flexBasis: 150 }}>
            <Button
              title={busy ? "처리 중" : `${config.attachTitle} ${config.image ? "변경" : "첨부"}`}
              icon="plus"
              tone="secondary"
              disabled={busy}
              onPress={() => attach(side, false)}
            />
          </View>
          {Boolean(config.image) && (
            <View style={{ flexGrow: 1, flexBasis: 120 }}>
              <Button
                title="사진 제거"
                icon="imageOff"
                tone="danger"
                disabled={busy}
                onPress={() => update(config.clear)}
              />
            </View>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={{ gap: 16 }}>
      {section("front")}
      <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 4 }} />
      {section("back")}
    </View>
  );
});
