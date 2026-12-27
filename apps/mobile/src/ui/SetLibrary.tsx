import React, { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { folderCards, setMatches, sortSets, tallyOf } from '../core/content';
import { choiceQuiz } from '@flashcards/shared';
import { OFTEN_WRONG_LABEL, RECALL_FILTER_OPTIONS, oftenWrongIds, setMatchesRecall, type RecallFilter } from '@flashcards/types';
import { store, useStore } from '../platform/runtime';
import { SetTile } from './SetTile';
import { FolderForm } from './FolderForm';
import { Icon } from './Icon';
import { Button, Empty, Dialog, Field, NoticeDialog, Select, attempt, confirm } from './kit';
import { confirmArchive, setSortOptions, libraryStyles } from './libraryShared';
import type { Navigation } from './navigation';
import { radius, useThemedStyles, useUI, type Palette } from './theme';
import { Text } from './Typography';
import { useCollectionGrid } from './useCollectionGrid';
import { useActiveLibrary } from './useActiveLibrary';
import { useSetTallies } from './useSetTallies';
import { useScreenNow } from './useScreenNow';

type SetStatusFilter = 'all' | 'root' | RecallFilter;

/** Displays all sets or the sets inside a specific folder with search, status filters, and sort options. */
export function SetLibrary({
  nav,
  folderId,
}: {
  nav: Navigation;
  folderId?: string;
}) {
  const { colors, s } = useUI();
  const styles = useThemedStyles(createStyles);
  const { cards, sets, folders, preferences, status } = useStore();
  // A folder's own page lists its sets; everywhere else archived folders' sets stay hidden.
  const active = useActiveLibrary();
  const listedSets = folderId ? sets : active.sets;
  const collectionGrid = useCollectionGrid('list');
  const now = useScreenNow();
  const tallies = useSetTallies(now);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [statusFilter, setStatusFilter] = useState<SetStatusFilter>('all');
  const [isEditFolderOpen, setIsEditFolderOpen] = useState(false);
  const [isFolderActionsOpen, setIsFolderActionsOpen] = useState(false);
  const currentFolder = folders.find((folder) => folder.id === folderId);
  const statusFilterOptions: Array<[SetStatusFilter, string]> = [
    ['all', '전체'],
    ...(folderId ? [] : [['root', '미분류'] as [SetStatusFilter, string]]),
    ...RECALL_FILTER_OPTIONS,
  ];
  const sortOption =
    (folderId ? preferences.folderSetSort : preferences.setSort) || 'date-desc';

  const filteredSets = useMemo(
    () =>
      sortSets(
        listedSets.filter((cardSet) => {
          if (folderId && cardSet.folderId !== folderId) return false;
          if (!folderId && statusFilter === 'root' && cardSet.folderId) return false;
          const setCards = cards.filter((card) => card.setId === cardSet.id);
          if (
            statusFilter !== 'all' &&
            statusFilter !== 'root' &&
            !setMatchesRecall(setCards, statusFilter, now)
          ) {
            return false;
          }
          return setMatches(cardSet, setCards, deferredQuery);
        }),
        sortOption
      ),
    [listedSets, cards, folderId, statusFilter, deferredQuery, sortOption, now]
  );

  const ownCards = useMemo(() => (folderId ? folderCards(cards, sets, folderId) : []), [cards, sets, folderId]);
  const oftenWrongCount = useMemo(
    () => (choiceQuiz.canBuild(ownCards) ? oftenWrongIds(ownCards, now).length : 0),
    [ownCards, now]
  );

  if (folderId && !currentFolder) {
    return (
      <NoticeDialog
        title="폴더를 찾을 수 없어요"
        message="다른 기기에서 삭제되었을 수 있습니다."
        buttons={[{ text: "돌아가기", onPress: nav.back }]}
      />
    );
  }

  return (
    <>
      <FlatList
        key={collectionGrid.columns}
        {...collectionGrid.listProps}
        data={filteredSets}
        keyExtractor={(cardSet) => cardSet.id}
        keyboardShouldPersistTaps="handled"
        refreshing={status === 'syncing'}
        onRefresh={() => {
          void store.sync();
        }}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            {currentFolder ? (
              <View style={[s.row, { flexWrap: 'nowrap' }]}>
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={s.row}>
                    <Icon name="folder" color={colors.icon} />
                    <Text style={s.label}>내 폴더</Text>
                  </View>
                  <Text style={s.title}>{currentFolder.title}</Text>
                  {Boolean(currentFolder.description) && (
                    <Text style={s.muted}>{currentFolder.description}</Text>
                  )}
                  <View style={[s.row, { marginTop: 6, gap: 8 }]}>
                    <Button
                      title="폴더 전체 학습"
                      icon="play"
                      tone="secondary"
                      onPress={() => nav.go({ type: 'study-folder', folderId: currentFolder.id })}
                    />
                    {oftenWrongCount > 0 && (
                      <Button
                        title={`${OFTEN_WRONG_LABEL} ${oftenWrongCount}장`}
                        icon="target"
                        tone="secondary"
                        onPress={() => nav.go({ type: 'folder-quiz', folderId: currentFolder.id, mode: 'choice', oftenWrong: true })}
                      />
                    )}
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="폴더 관리"
                  onPress={() => setIsFolderActionsOpen(true)}
                  style={libraryStyles.textAction}
                >
                  <Icon name="more" color={colors.icon} />
                </Pressable>
              </View>
            ) : (
              <Text style={s.title}>나의 배움이 모이는 곳</Text>
            )}
            <Field
              label="세트·카드 검색"
              placeholder="제목이나 카드 내용으로 찾아보세요"
              value={query}
              onChangeText={setQuery}
              returnKeyType="search"
            />
            <View
              style={[
                s.row,
                {
                  justifyContent: 'space-between',
                  flexWrap: 'nowrap',
                  gap: 8,
                  alignItems: 'center',
                },
              ]}
            >
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, alignItems: 'center' }}
                style={{ flexShrink: 1 }}
              >
                {statusFilterOptions.map(([optionValue, label]) => {
                  const isSelected = statusFilter === optionValue;
                  return (
                    <Pressable
                      key={optionValue}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      onPress={() => setStatusFilter(optionValue)}
                      style={[
                        styles.filterChip,
                        isSelected && styles.filterChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          isSelected && styles.filterChipTextActive,
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <View style={{ minWidth: 120, flexShrink: 0 }}>
                <Select
                  label="정렬"
                  value={sortOption}
                  options={setSortOptions}
                  onChange={(value) => {
                    void attempt(() =>
                      store.setPreferences(
                        folderId
                          ? { folderSetSort: value }
                          : { setSort: value }
                      )
                    );
                  }}
                />
              </View>
            </View>
            <View
              style={[
                s.row,
                {
                  justifyContent: 'space-between',
                  flexWrap: 'nowrap',
                  marginBottom: 4,
                },
              ]}
            >
              <Text numberOfLines={1} style={[s.label, { flex: 1, minWidth: 0 }]}>
                학습 세트 {filteredSets.length}개
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => nav.go({ type: 'edit-set', folderId })}
                style={[libraryStyles.textAction, { flexShrink: 0 }]}
              >
                <Icon name="plus" size={16} />
                <Text numberOfLines={1} style={[s.label, { color: colors.primary }]}>
                  새 세트
                </Text>
              </Pressable>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={{ gap: 10 }}>
            <Empty
              title={
                query || statusFilter !== 'all'
                  ? '조건에 맞는 세트가 없어요'
                  : '첫 세트를 만들어 보세요'
              }
            />
            {query || statusFilter !== 'all' ? (
              <Button
                title="검색 및 필터 초기화"
                icon="rotate"
                tone="secondary"
                onPress={() => {
                  setQuery('');
                  setStatusFilter('all');
                }}
              />
            ) : (
              <Button
                title="학습 세트 만들기"
                icon="plus"
                onPress={() => nav.go({ type: 'edit-set', folderId })}
              />
            )}
          </View>
        }
        renderItem={({ item: cardSet }) => (
          <View style={collectionGrid.itemStyle}>
            <SetTile set={cardSet} tally={tallyOf(tallies, cardSet.id)} nav={nav} />
          </View>
        )}
      />
      {isFolderActionsOpen && currentFolder && (
        <Dialog title="폴더 관리" onClose={() => setIsFolderActionsOpen(false)}>
          <Button
            title="폴더 정보 수정"
            icon="edit"
            tone="secondary"
            onPress={() => {
              setIsFolderActionsOpen(false);
              setIsEditFolderOpen(true);
            }}
          />
          <Button
            title="폴더 아카이브"
            icon="archive"
            tone="secondary"
            onPress={() => confirmArchive(currentFolder, () => {
              setIsFolderActionsOpen(false);
              nav.back();
            })}
          />
          <Button
            title="폴더 삭제"
            icon="trash"
            tone="danger"
            onPress={() =>
              confirm(
                '폴더를 삭제할까요?',
                '안에 있는 세트는 미분류로 이동하며 카드는 유지됩니다.',
                async () => {
                  await store.deleteFolder(currentFolder.id);
                  setIsFolderActionsOpen(false);
                  nav.back();
                }
              )
            }
          />
        </Dialog>
      )}
      {isEditFolderOpen && (
        <FolderForm
          id={folderId}
          onClose={() => setIsEditFolderOpen(false)}
          onSaved={() => setIsEditFolderOpen(false)}
        />
      )}
    </>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    filterChip: {
      minHeight: 38,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.control + 2,
      backgroundColor: colors.subtle,
      borderWidth: 1,
      borderColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    filterChipActive: {
      backgroundColor: colors.pale,
      borderColor: colors.accentBorder,
      boxShadow: `0px 1px 2px ${colors.shadow}`,
    },
    filterChipText: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.muted,
    },
    filterChipTextActive: {
      fontWeight: '700',
      color: colors.primary,
    },
  });
