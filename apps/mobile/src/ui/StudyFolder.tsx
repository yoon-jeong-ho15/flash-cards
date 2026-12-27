import { CollectionLayoutToggle } from './CollectionLayoutToggle';
import { CollectionIcon, SetSummary } from './CollectionSurface';
import { StudyOrderModal } from './StudyOrderModal';
import { useCollectionGrid } from './useCollectionGrid';
import { useUI } from './theme';
import { Text } from './Typography';
import React, { useMemo, useState } from "react";
import { FlatList, Pressable, View } from 'react-native';
import { folderCards, sortSets, tallyOf } from "../core/content";
import { availableQuizModes } from "@flashcards/shared";
import { OFTEN_WRONG_LABEL, QUIZ_MODE_LABEL, oftenWrongIds } from "@flashcards/types";
import { useSetTallies } from "./useSetTallies";
import { useStore } from "../platform/runtime";
import { Button, Empty, NoticeDialog } from "./kit";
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
  const quizModes = useMemo(() => availableQuizModes(cards), [cards]);
  const oftenWrongCount = useMemo(() => (quizModes.choice ? oftenWrongIds(cards, now).length : 0), [quizModes, cards, now]);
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
                title={`폴더 전체 ${QUIZ_MODE_LABEL.choice}`}
                icon="listChecks"
                tone="secondary"
                disabled={!quizModes.choice}
                onPress={() => nav.go({ type: "folder-quiz", folderId, mode: "choice" })}
              />
              <Button
                title={`폴더 전체 ${QUIZ_MODE_LABEL.list}`}
                icon="listTodo"
                tone="secondary"
                disabled={!quizModes.list}
                onPress={() => nav.go({ type: "folder-quiz", folderId, mode: "list" })}
              />
              {oftenWrongCount > 0 && (
                <Button
                  title={`${OFTEN_WRONG_LABEL} ${oftenWrongCount}장`}
                  icon="target"
                  tone="secondary"
                  onPress={() => nav.go({ type: "folder-quiz", folderId, mode: "choice", oftenWrong: true })}
                />
              )}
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
