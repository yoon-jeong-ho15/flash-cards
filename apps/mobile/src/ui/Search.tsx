import React, { useDeferredValue, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { cardMatches, matches, orderedCards, plainText, sortSets } from '../core/content';
import { useStore } from '../platform/runtime';
import { CollectionLayoutToggle } from './CollectionLayoutToggle';
import { SetTile } from './SetTile';
import { Button, Empty, Field } from './kit';
import { libraryStyles } from './libraryShared';
import type { Navigation } from './navigation';
import { useUI } from './theme';
import { Text } from './Typography';
import { useCollectionGrid } from './useCollectionGrid';

/** Searches across folders, sets, and card content. */
export function Search({ nav, initialQuery = '' }: { nav: Navigation; initialQuery?: string }) {
  const { s } = useUI();
  const { sets, folders, cards } = useStore();
  const collectionGrid = useCollectionGrid();
  const [query, setQuery] = useState(initialQuery);
  const deferredQuery = useDeferredValue(query);
  const matchingSets = sortSets(
    sets.filter(
      (cardSet) =>
        matches(`${cardSet.title} ${cardSet.description || ''}`, deferredQuery) ||
        cards.some(
          (card) => card.setId === cardSet.id && cardMatches(card, deferredQuery)
        )
    ),
    'date-desc'
  );
  const matchingCards = deferredQuery.trim()
    ? sets.flatMap((cardSet) =>
        orderedCards(cards, cardSet.id)
          .filter((card) => cardMatches(card, deferredQuery))
          .map((card, index) => ({ card, cardSet, index }))
      )
    : [];
  const shownCards = matchingCards.slice(0, 50);
  const matchingFolders = deferredQuery.trim()
    ? folders.filter((folder) =>
        matches(`${folder.title} ${folder.description || ''}`, deferredQuery)
      )
    : [];

  return (
    <FlatList
      key={collectionGrid.columns}
      numColumns={collectionGrid.columns}
      columnWrapperStyle={
        collectionGrid.columns > 1 ? collectionGrid.rowStyle : undefined
      }
      data={matchingSets}
      keyExtractor={(cardSet) => cardSet.id}
      contentContainerStyle={[s.page, { gap: 0 }]}
      ListHeaderComponentStyle={{ marginBottom: 12 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        <View style={{ gap: 12 }}>
          <View
            style={[
              s.row,
              { justifyContent: 'space-between', flexWrap: 'nowrap' },
            ]}
          >
            <Text numberOfLines={1} style={[s.title, { flex: 1, minWidth: 0 }]}>
              검색
            </Text>
            <CollectionLayoutToggle />
          </View>
          <Field
            label="내 학습 자료 검색"
            placeholder="세트, 폴더, 카드 내용 검색"
            value={query}
            onChangeText={setQuery}
            autoFocus={!initialQuery}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
          {Boolean(query) && (
            <Pressable
              accessibilityRole="button"
              onPress={() => setQuery('')}
              style={[libraryStyles.textAction, { alignSelf: 'flex-end' }]}
            >
              <Text style={s.label}>검색어 지우기</Text>
            </Pressable>
          )}
          {matchingFolders.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text style={s.label}>폴더 {matchingFolders.length}개</Text>
              <View style={collectionGrid.wrapStyle}>
                {matchingFolders.map((folder) => (
                  <View key={folder.id} style={collectionGrid.itemStyle}>
                    <Button
                      title={`폴더 · ${folder.title}`}
                      icon="folder"
                      tone="secondary"
                      onPress={() =>
                        nav.go({ type: 'folder', folderId: folder.id })
                      }
                    />
                  </View>
                ))}
              </View>
            </View>
          )}
          <Text
            accessibilityLiveRegion="polite"
            style={[s.label, { marginBottom: 6 }]}
          >
            {deferredQuery.trim()
              ? `검색된 학습 세트 ${matchingSets.length}개`
              : '최근 수정한 학습 세트'}
          </Text>
        </View>
      }
      ListFooterComponent={
        shownCards.length > 0 ? (
          <View style={{ gap: 8, marginTop: 16 }}>
            <Text accessibilityLiveRegion="polite" style={s.label}>
              검색된 카드 {matchingCards.length}장
            </Text>
            {shownCards.map(({ card, cardSet, index }) => (
              <Pressable
                key={card.id}
                accessibilityRole="button"
                accessibilityLabel={`${cardSet.title} 세트의 ${index + 1}번 카드 열기`}
                onPress={() =>
                  nav.go({ type: 'set', setId: cardSet.id, focusCardId: card.id })
                }
                style={({ pressed }) => [
                  s.box,
                  { marginBottom: 0, padding: 14, gap: 4, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Text numberOfLines={1} style={s.label}>
                  {cardSet.title} · {String(index + 1).padStart(2, '0')}
                </Text>
                <Text numberOfLines={2} style={s.text}>
                  {plainText(card.termRichText) || '내용 없음'}
                </Text>
                <Text numberOfLines={2} style={[s.text, { opacity: 0.7 }]}>
                  {plainText(card.definitionRichText)}
                </Text>
              </Pressable>
            ))}
            {matchingCards.length > shownCards.length && (
              <Text style={s.label}>
                {`상위 ${shownCards.length}장만 표시했어요. 검색어를 더 구체적으로 입력해 보세요.`}
              </Text>
            )}
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        !matchingFolders.length && !shownCards.length ? (
          <Empty
            title={
              deferredQuery.trim()
                ? '검색 결과가 없어요'
                : '아직 학습 자료가 없어요'
            }
            detail={
              deferredQuery.trim()
                ? '다른 단어나 더 짧은 검색어로 찾아보세요.'
                : '라이브러리에서 첫 세트를 만들어 보세요.'
            }
          />
        ) : undefined
      }
      renderItem={({ item: cardSet }) => (
        <View style={collectionGrid.itemStyle}>
          <SetTile set={cardSet} nav={nav} />
        </View>
      )}
    />
  );
}
