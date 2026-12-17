import { CollectionLayoutToggle } from './CollectionLayoutToggle';
import { useCollectionGrid } from './useCollectionGrid';
import { type Palette, useUI } from './theme';
import { Text } from './Typography';
import React, { useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import { cardListItems, cardMatches, orderedCards, plainText, quizFrontKey } from "../core/content";
import { canBuildListQuiz, canBuildQuiz, type QuizMode } from "@flashcards/types";
import { parseDocument } from 'htmlparser2';
import { store, useStore } from "../platform/runtime";
import { Attachment, Button, Chips, Empty, Dialog, Field, NoticeDialog, attempt, confirm, useImage } from "./kit";
import { Icon } from "./Icon";
import { SetInfoForm } from "./SetInfoForm";
import { CardOrderSheet } from "./CardOrderSheet";
import { useCover } from "./cover";
import type { Navigation } from "./navigation";
import type { Card } from "../core/types";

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

export function SetDetail({
  setId,
  focusCardId,
  nav,
}: {
  setId: string;
  focusCardId?: string;
  nav: Navigation;
}) {
  const { colors, s } = useUI();
  const { sets, folders, cards } = useStore();
  const grid = useCollectionGrid();
  const cardSet = sets.find((d) => d.id === setId);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "learned" | "unlearned">("all");
  const [editingInfo, setEditingInfo] = useState(false);
  const [actions, setActions] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [choosingQuiz, setChoosingQuiz] = useState(false);
  const cover = useCover(setId);
  const openImage = useImage();
  const own = orderedCards(cards, setId);
  const learnedCount = own.filter((c) => c.learned).length;
  const hasUnlearned = learnedCount < own.length;
  const quizModes = useMemo<Record<QuizMode, boolean>>(
    () => ({ choice: canBuildQuiz(own, quizFrontKey), list: canBuildListQuiz(own, cardListItems) }),
    [cards, setId],
  );
  const canQuiz = quizModes.choice || quizModes.list;
  const startQuiz = (mode: QuizMode) => {
    setChoosingQuiz(false);
    nav.go({ type: "quiz", setId, mode });
  };
  const startStudy = (shuffle: boolean, onlyDifficult: boolean) => {
    setChoosing(false);
    nav.go({ type: "study", setId, shuffle, onlyDifficult });
  };
  const visible = own.filter(
    (c) =>
      (filter === "all" || c.learned === (filter === "learned")) &&
      cardMatches(c, query),
  );
  const listRef = useRef<FlatList<Card>>(null);
  const [highlightId, setHighlightId] = useState(focusCardId);
  const centerFocused = () => {
    const at = visible.findIndex((c) => c.id === focusCardId);
    if (at < 0) return;
    listRef.current?.scrollToIndex({
      index: Math.floor(at / grid.columns),
      viewPosition: 0.5,
      animated: false,
    });
  };
  useEffect(() => {
    if (!focusCardId || !cardSet) return;
    const timer = setTimeout(centerFocused, 60);
    const fade = setTimeout(() => setHighlightId(undefined), 2200);
    return () => {
      clearTimeout(timer);
      clearTimeout(fade);
    };
    // Only on arrival; later edits to the list must not yank the scroll position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusCardId, Boolean(cardSet)]);
  if (!cardSet)
    return (
      <NoticeDialog
        title="세트를 찾을 수 없어요"
        message="다른 기기에서 삭제되었을 수 있습니다."
        buttons={[{ text: "돌아가기", onPress: nav.back }]}
      />
    );
  const folder = folders.find((f) => f.id === cardSet.folderId);
  return (
    <>
      <FlatList
        ref={listRef}
        key={grid.columns}
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          // Rows that were never rendered have no measured layout yet: jump close, then retry.
          listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
          setTimeout(centerFocused, 120);
        }}
        numColumns={grid.columns}
        columnWrapperStyle={grid.columns > 1 ? grid.rowStyle : undefined}
        data={visible}
        keyExtractor={(c) => c.id}
        contentContainerStyle={[s.page, { gap: 0 }]}
        ListHeaderComponentStyle={{ marginBottom: 12 }}
        windowSize={3}
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <View style={[styles.hero, { backgroundColor: cover }]}>
              <View style={[s.row, { justifyContent: "space-between", flexWrap: "nowrap" }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={folder ? `${folder.title} 폴더로 이동` : "미분류 학습 세트"}
                  onPress={() => folder && nav.go({ type: "folder", folderId: folder.id })}
                  style={[s.row, { minHeight: 44, flexShrink: 1, gap: 6 }]}
                >
                  <Icon name="folder" size={15} color={colors.ink} />
                  <Text numberOfLines={1} style={[s.label, { color: colors.ink, flexShrink: 1 }]}>
                    {folder?.title || "미분류"}
                  </Text>
                  {folder && <Icon name="chevron" size={14} color={colors.ink} />}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="학습 세트 관리"
                  onPress={() => setActions(true)}
                  style={styles.iconButton}
                >
                  <Icon name="more" color={colors.ink} />
                </Pressable>
              </View>
              <View style={{ gap: 6 }}>
                <Text accessibilityRole="header" style={[s.title, { fontSize: 26, lineHeight: 34 }]}>
                  {cardSet.title}
                </Text>
                {Boolean(cardSet.description) && (
                  <Text style={[s.text, { color: colors.ink, opacity: 0.8 }]}>{cardSet.description}</Text>
                )}
              </View>
              <View style={[s.row, { flexWrap: "nowrap", gap: 12 }]}>
                <View
                  accessibilityRole="progressbar"
                  accessibilityLabel="세트 진도"
                  accessibilityValue={{ min: 0, max: own.length, now: learnedCount }}
                  style={[styles.heroTrack, { backgroundColor: `${colors.ink}1F` }]}
                >
                  <View
                    style={{
                      width: own.length ? `${(learnedCount / own.length) * 100}%` : 0,
                      height: "100%",
                      borderRadius: 99,
                      backgroundColor: colors.ink,
                    }}
                  />
                </View>
                <Text numberOfLines={1} style={[s.label, { color: colors.ink, flexShrink: 0 }]}>
                  {learnedCount} / {own.length} 기억
                </Text>
              </View>
            </View>
            <View style={[s.row, { justifyContent: "space-between", flexWrap: "nowrap", marginTop: 12 }]}>
              <Text accessibilityRole="header" numberOfLines={1} style={[s.h2, { flex: 1, minWidth: 0 }]}>
                카드 {own.length}장
              </Text>
              <View style={[s.row, { flexWrap: "nowrap", gap: 8, flexShrink: 0 }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="카드 순서 변경"
                  accessibilityState={{ disabled: own.length < 2 }}
                  disabled={own.length < 2}
                  onPress={() => setOrdering(true)}
                  style={({ pressed }) => [
                    styles.pill,
                    { borderColor: colors.border, backgroundColor: pressed ? colors.subtle : colors.card },
                    own.length < 2 && { opacity: 0.4 },
                  ]}
                >
                  <Icon name="arrow-up" size={15} color={colors.ink} />
                  <Text numberOfLines={1} style={[s.label, { color: colors.ink, fontSize: 13 }]}>순서 변경</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="카드 추가하기"
                  onPress={() => nav.go({ type: "edit-set", setId, appendCard: true })}
                  style={({ pressed }) => [
                    styles.pill,
                    { borderColor: colors.primary, backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Icon name="plus" size={15} color={colors.onPrimary ?? colors.bg} />
                  <Text numberOfLines={1} style={[s.label, { color: colors.onPrimary ?? colors.bg, fontSize: 13 }]}>추가</Text>
                </Pressable>
              </View>
            </View>
            <Field
              label="카드 내용 검색"
              placeholder="찾고 싶은 카드가 있나요?"
              value={query}
              onChangeText={setQuery}
            />
            <Chips
              value={filter}
              options={[
                ["all", `전체 ${own.length}`],
                ["unlearned", "학습 중"],
                ["learned", "기억했어요"],
              ]}
              onChange={setFilter}
            />
            <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'nowrap', marginBottom: 6 }]}>
              <Text numberOfLines={1} style={[s.label, { flex: 1, minWidth: 0 }]}>{visible.length}장의 카드</Text>
              <CollectionLayoutToggle />
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={{ gap: 12 }}>
            <Empty
              title={
                own.length
                  ? "조건에 맞는 카드가 없어요"
                  : "첫 카드를 채워보세요"
              }
              detail={
                own.length
                  ? "검색어나 학습 상태를 변경해 보세요."
                  : "질문과 답을 입력하면 학습을 시작할 수 있어요."
              }
            />
            {!own.length && (
              <Button
                title="카드 추가하기"
                icon="plus"
                onPress={() =>
                  nav.go({ type: "edit-set", setId, appendCard: true })
                }
              />
            )}
          </View>
        }
        renderItem={({ item }) => (
          <View style={grid.itemStyle}>
            <View
              style={[
                s.box,
                { flex: 1, marginBottom: 0, padding: 14, gap: 10 },
                item.id === highlightId && { borderColor: colors.primary, borderWidth: 2 },
              ]}
            >
              <View style={[s.row, { justifyContent: "space-between" }]}>
                <Text style={s.label}>
                  {String(own.findIndex((c) => c.id === item.id) + 1).padStart(
                    2,
                    "0",
                  )}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="카드 수정"
                  onPress={() =>
                    nav.go({ type: "edit-set", setId, focusCardId: item.id })
                  }
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="pencil" size={16} color={colors.icon} />
                </Pressable>
              </View>
              <View style={{ gap: 6 }}>
                <Text style={s.label}>질문</Text>
                <CardPreview html={item.termRichText} onImage={openImage} />
                <Attachment url={item.frontImageUrl} />
              </View>
              <View style={{ height: 1, backgroundColor: colors.border }} />
              <View style={{ gap: 6 }}>
                <Text style={s.label}>답변</Text>
                <CardPreview html={item.definitionRichText} onImage={openImage} />
                <Attachment url={item.backImageUrl || item.imageUrl} />
              </View>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: item.learned }}
                onPress={() => {
                  void attempt(() => store.setLearned(item.id, !item.learned));
                }}
                style={[
                  s.row,
                  { minHeight: 44, alignSelf: "flex-start", gap: 8 },
                ]}
              >
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 7,
                    borderWidth: 1.5,
                    borderColor: item.learned ? colors.success : colors.border,
                    backgroundColor: item.learned ? colors.successBg : colors.card,
                    justifyContent: "center",
                    alignItems: "center",
                  }}
                >
                  {item.learned && (
                    <Icon name="check" size={13} color={colors.success} />
                  )}
                </View>
                <Text
                  style={[
                    s.label,
                    { color: item.learned ? colors.success : colors.muted, flexShrink: 1 },
                  ]}
                >
                  {item.learned ? "기억했어요" : "기억한 카드로 표시"}
                </Text>
              </Pressable>
            </View>
          </View>
        )}
      />
      <View style={[s.dock, { flexDirection: "row" }]}>
        <View style={{ flex: 1 }}>
          <Button
            title="학습하기"
            icon="play"
            disabled={!own.length}
            onPress={() => setChoosing(true)}
          />
        </View>
        <Button
          title="테스트"
          icon="target"
          tone="secondary"
          disabled={!canQuiz}
          onPress={() => setChoosingQuiz(true)}
        />
      </View>
      {choosing && (
        <Dialog title="학습 방식 선택" onClose={() => setChoosing(false)}>
          <Button title="순서대로" icon="layers" tone="secondary" onPress={() => startStudy(false, false)} />
          <Button title="섞기" icon="shuffle" tone="secondary" onPress={() => startStudy(true, false)} />
          <Button
            title="못 외운 카드만"
            icon="rotate"
            tone="secondary"
            disabled={!hasUnlearned}
            onPress={() => startStudy(false, true)}
          />
        </Dialog>
      )}
      {choosingQuiz && (
        <Dialog title="테스트 방식 선택" onClose={() => setChoosingQuiz(false)}>
          <Button
            title="4지선다 · 뜻 보고 앞면 고르기"
            icon="listChecks"
            tone="secondary"
            disabled={!quizModes.choice}
            onPress={() => startQuiz("choice")}
          />
          <Button
            title="항목 모두 고르기 · 앞면 보고 '-' 항목 고르기"
            icon="listTodo"
            tone="secondary"
            disabled={!quizModes.list}
            onPress={() => startQuiz("list")}
          />
          {!quizModes.list && (
            <Text style={s.muted}>항목 고르기는 뒷면에 '-'로 시작하는 목록이 있는 카드가 여러 장 필요해요.</Text>
          )}
        </Dialog>
      )}
      {ordering && (
        <CardOrderSheet
          cards={own}
          setTitle={cardSet.title}
          onClose={() => setOrdering(false)}
          onSave={ids => store.reorderCards(setId, ids)}
        />
      )}
      {editingInfo && <SetInfoForm id={setId} onClose={() => setEditingInfo(false)} />}
      {actions && (
        <Dialog title={cardSet.title} onClose={() => setActions(false)}>
          <Button
            title="세트 정보 수정"
            icon="edit"
            tone="secondary"
            onPress={() => {
              setActions(false);
              setEditingInfo(true);
            }}
          />
          <Button
            title="세트 편집"
            icon="pencil"
            tone="secondary"
            onPress={() => {
              setActions(false);
              nav.go({ type: "edit-set", setId });
            }}
          />
          <Button
            title="진행도 초기화"
            icon="reset"
            tone="secondary"
            onPress={() =>
              confirm(
                "학습 진행도를 초기화할까요?",
                "모든 카드를 미학습 상태로 변경합니다.",
                async () => {
                  await store.resetProgress(setId);
                  setActions(false);
                },
              )
            }
          />
          <Button
            title="세트 삭제"
            icon="trash"
            tone="danger"
            onPress={() =>
              confirm(
                "학습 세트를 삭제할까요?",
                "세트와 모든 카드가 삭제됩니다.",
                async () => {
                  await store.deleteSet(setId);
                  setActions(false);
                  nav.back();
                },
              )
            }
          />
        </Dialog>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  hero: {
    marginHorizontal: -16,
    marginTop: -16,
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 24,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    gap: 16,
    marginBottom: 8,
  },
  heroTrack: { flex: 1, height: 8, borderRadius: 99, overflow: "hidden" },
  iconButton: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", marginRight: -10 },
  pill: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 36, paddingVertical: 4, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1 },
  textAction: { minHeight: 44, justifyContent: "center", paddingHorizontal: 6 },
});
