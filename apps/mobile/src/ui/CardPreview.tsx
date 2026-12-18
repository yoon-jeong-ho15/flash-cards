import React, { useMemo } from "react";
import { Image, Platform, Pressable, View } from "react-native";
import { parseDocument } from "htmlparser2";
import { plainText } from "../core/content";
import { store, useStore } from "../platform/runtime";
import { Text } from "./Typography";
import { useUI, type Palette } from "./theme";

type DomNode = {
  type: string;
  name?: string;
  data?: string;
  attribs?: Record<string, string>;
  children?: DomNode[];
};

function renderDomNode(
  node: DomNode,
  key: string | number,
  colors: Palette,
  onImage?: (url: string) => void
): React.ReactNode {
  if (node.type === 'text') {
    return node.data ?? '';
  }
  if (node.type === 'tag') {
    const children = node.children?.map((child, i) =>
      renderDomNode(child, `${key}-${i}`, colors, onImage)
    );
    switch (node.name) {
      case 'strong':
      case 'b':
        return <Text key={key} style={{ fontWeight: '700' }}>{children}</Text>;
      case 'em':
      case 'i':
        return <Text key={key} style={{ fontStyle: 'italic' }}>{children}</Text>;
      case 'u':
        return <Text key={key} style={{ textDecorationLine: 'underline' }}>{children}</Text>;
      case 's':
      case 'del':
        return <Text key={key} style={{ textDecorationLine: 'line-through' }}>{children}</Text>;
      case 'mark':
        return (
          <Text key={key} style={{ backgroundColor: colors.highlight, color: colors.highlightInk, borderRadius: 2, paddingHorizontal: 2 }}>
            {children}
          </Text>
        );
      case 'code':
        return (
          <Text key={key} style={{ fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', backgroundColor: colors.infoBg, color: colors.info, fontSize: 13 }}>
            {children}
          </Text>
        );
      case 'br':
        return '\n';
      case 'p':
        return (
          <Text key={key} style={{ fontSize: 15, lineHeight: 22, color: colors.ink }}>
            {children}
            {'\n'}
          </Text>
        );
      case 'li':
        return (
          <Text key={key} style={{ fontSize: 15, lineHeight: 22, color: colors.ink }}>
            {'• '}
            {children}
            {'\n'}
          </Text>
        );
      case 'img': {
        const src = node.attribs?.src;
        if (!src) return null;
        return (
          <Pressable key={key} accessibilityRole="button" accessibilityLabel="첨부 이미지 확대" onPress={() => onImage?.(src)} style={{ marginVertical: 4 }}>
            <Image source={{ uri: src }} resizeMode="contain" style={{ width: '100%', height: 160, borderRadius: 8 }} />
          </Pressable>
        );
      }
      default:
        return <React.Fragment key={key}>{children}</React.Fragment>;
    }
  }
  return null;
}

/** A card side's rich text, drawn with native views for lists and quizzes. */
export function CardPreview({
  html,
  onImage,
}: {
  html: string;
  onImage?: (url: string) => void;
}) {
  const { colors } = useUI();
  const { imageCache } = useStore();
  const content = useMemo(() => {
    if (!html || !html.trim()) return null;
    try {
      const doc = parseDocument(store.displayHTML(html));
      return (doc.children as DomNode[]).map((child, i) =>
        renderDomNode(child, i, colors, onImage)
      );
    } catch {
      return <Text style={{ fontSize: 15, lineHeight: 22, color: colors.ink }}>{plainText(html)}</Text>;
    }
  }, [html, colors, onImage, imageCache]);

  if (!content || (Array.isArray(content) && content.length === 0)) {
    return <Text style={{ fontSize: 13, color: colors.muted, fontStyle: 'italic' }}>내용 없음</Text>;
  }

  return <View style={{ minHeight: 22 }}>{content}</View>;
}
