import { CollectionLayoutToggle } from './CollectionLayoutToggle';
import { CollectionIcon, SetSummary } from './CollectionSurface';
import { StudyOrderModal } from './StudyOrderModal';
import { useCollectionGrid } from './useCollectionGrid';
import { useUI } from './theme';
import { Text } from './Typography';
import React, { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { canBuildListQuiz, canBuildQuiz, type QuizMode } from "@flashcards/types";
import { cardListItems, folderCards, quizFrontKey, sortSets, tallyOf } from "../core/content";
import { useSetTallies } from "./useSetTallies";
import { useStore } from "../platform/runtime";
import { Button, Empty, NoticeDialog } from "./kit";
import { Icon } from "./Icon";
import type { Navigation } from "./navigation";
import { useScreenNow } from "./useScreenNow";

export function StudyFolder({
  folderId,
  nav,
}: {
  folderId: string;
  nav: Navigation;
}) {
  const { s } = useUI();
  const state = useStore();
  const grid = useCollectionGrid();
  const now = useScreenNow();
  const tallies = useSetTallies(now);
  const [selectedSetId, setSelectedSetId] = useState<string | null>(null);
  const folder = state.folders.find((item) => item.id === folderId);
  const sets = sortSets(
    state.sets.filter((cardSet) => cardSet.folderId === folderId),
    state.preferences.folderSetSort || "date-desc",
  );
  const cards = useMemo(() => folderCards(state.cards, state.sets, folderId), [state.cards, state.sets, folderId]);
  const count = cards.length;
  const quizModes = useMemo<Record<QuizMode, boolean>>(
    () => ({ choice: canBuildQuiz(cards, quizFrontKey), list: canBuildListQuiz(cards, cardListItems) }),
    [cards],
  );
  const selectedSet = sets.find((cardSet) => cardSet.id === selectedSetId);
  if (!folder)
    return (
      <NoticeDialog
        title="폴더를 찾을 수 없어요"
        buttons={[{ text: "돌아가기", onPress: nav.back }]}
      />
    );
  return (
    <>
      <FlatList
        key={grid.columns}
        {...grid.listProps}
        data={sets}
        keyExtractor={(cardSet) => cardSet.id}
        ListHeaderComponent={
          <View style={{ gap: 14, marginBottom: 4 }}>
            <View style={[s.row, { flexWrap: "nowrap", alignItems: "flex-start", gap: 12 }]}>
              <CollectionIcon kind="folder" size={40} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={s.title}>{folder.title}</Text>
                {Boolean(folder.description) && (
                  <Text style={s.muted}>{folder.description}</Text>
                )}
                <Text style={s.label}>
                  학습 세트 {sets.length}개 · 카드 {count}장
                </Text>
              </View>
            </View>
            <View style={{ gap: 8 }}>
              <Button
                title="폴더 전체 정방향 학습"
                icon="layers"
                disabled={!count}
                onPress={() =>
                  nav.go({ type: "folder-study", folderId, shuffle: false })
                }
              />
              <Button
                title="폴더 전체 랜덤 학습"
                icon="shuffle"
                tone="secondary"
                disabled={!count}
                onPress={() =>
                  nav.go({ type: "folder-study", folderId, shuffle: true })
                }
              />
              <Button
                title="폴더 전체 4지선다"
                icon="listChecks"
                tone="secondary"
                disabled={!quizModes.choice}
                onPress={() => nav.go({ type: "folder-quiz", folderId, mode: "choice" })}
              />
              <Button
                title="폴더 전체 항목 모두 고르기"
                icon="listTodo"
                tone="secondary"
                disabled={!quizModes.list}
                onPress={() => nav.go({ type: "folder-quiz", folderId, mode: "list" })}
              />
            </View>
            <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'nowrap' }]}>
              <Text numberOfLines={1} style={[s.h2, { flex: 1, minWidth: 0 }]}>세트별 학습</Text>
              <CollectionLayoutToggle />
            </View>
          </View>
        }
        ListEmptyComponent={
          <Empty
            title="아직 학습 세트가 없어요"
            detail="라이브러리에서 이 폴더에 학습 세트를 추가해 주세요."
          />
        }
        renderItem={({ item }) => {
          const tally = tallyOf(tallies, item.id);
          const { total } = tally;
          return (
            <View style={grid.itemStyle}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.title}, 카드 ${total}장, ${total ? "학습 순서 선택" : "학습할 카드 없음"}`}
                accessibilityState={{ disabled: !total }}
                disabled={!total}
                style={{ flex: 1 }}
                onPress={() => setSelectedSetId(item.id)}
              >
                {({ pressed }) => (
                  <SetSummary hideDetails pressed={pressed} title={item.title} tally={tally} />
                )}
              </Pressable>
            </View>
          );
        }}
      />
      {selectedSet && (
        <StudyOrderModal
          title={selectedSet.title}
          onClose={() => setSelectedSetId(null)}
          onChoose={(shuffle) => {
            setSelectedSetId(null);
            nav.go({ type: "study", setId: selectedSet.id, shuffle, notRememberedOnly: false });
          }}
        />
      )}
    </>
  );
}

export function SetStudyOptions({
  setId,
  nav,
}: {
  setId: string;
  nav: Navigation;
}) {
  const { colors, s } = useUI();
  const { sets, cards } = useStore();
  const [shuffle, setShuffle] = useState(false);
  const cardSet = sets.find((item) => item.id === setId);
  const count = cards.filter((card) => card.setId === setId).length;
  if (!cardSet)
    return (
      <NoticeDialog
        title="세트를 찾을 수 없어요"
        buttons={[{ text: "돌아가기", onPress: nav.back }]}
      />
    );
  return (
    <>
      <ScrollView
        contentContainerStyle={s.page}
        showsVerticalScrollIndicator={false}
      >
        <View style={[s.row, { flexWrap: "nowrap", gap: 12 }]}>
          <CollectionIcon kind="set" size={40} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.title}>{cardSet.title}</Text>
            <Text style={s.muted}>전체 카드 {count}장</Text>
          </View>
        </View>
        <View style={{ gap: 12 }}>
          <Text style={s.h2}>학습 순서</Text>
          {(
            [
              [false, "layers", "정방향 학습"],
              [true, "shuffle", "순서 섞어 학습"],
            ] as const
          ).map(([value, icon, title]) => (
            <Pressable
              key={title}
              accessibilityRole="radio"
              accessibilityLabel={title}
              accessibilityState={{ checked: shuffle === value }}
              onPress={() => setShuffle(value)}
              style={[
                s.box,
                {
                  borderColor:
                    shuffle === value ? colors.primary : colors.border,
                  backgroundColor:
                    shuffle === value ? colors.pale : colors.card,
                },
              ]}
            >
              <View style={[s.row, { flexWrap: "nowrap", gap: 12 }]}>
                <Icon name={icon} size={22} />
                <Text style={[s.h2, { flex: 1 }]}>{title}</Text>
                {shuffle === value && <Icon name="check" />}
              </View>
            </Pressable>
          ))}
        </View>
        {!count && (
          <Empty
            title="학습할 카드가 없어요"
            detail="라이브러리에서 이 세트에 카드를 추가해 주세요."
          />
        )}
      </ScrollView>
      <View style={s.dock}>
        <Button
          title="학습 시작하기"
          icon="play"
          disabled={!count}
          onPress={() =>
            nav.go({ type: "study", setId, shuffle, notRememberedOnly: false })
          }
        />
      </View>
    </>
  );
}
