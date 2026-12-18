import React, { useState } from 'react';
import { View } from 'react-native';
import { store, useStore } from '../platform/runtime';
import { CollectionIcon } from './CollectionSurface';
import { Button, attempt } from './kit';
import { useUI } from './theme';
import { Text } from './Typography';

/** The account page's list of archived folders, each with a button that brings it back to the library. */
export function ArchivedFolders() {
  const { colors, s } = useUI();
  const { folders, sets } = useStore();
  const [restoring, setRestoring] = useState<string | null>(null);
  const archived = folders
    .filter((folder) => folder.archivedAt)
    .sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0));

  const restore = (id: string) => {
    setRestoring(id);
    void attempt(() => store.setFolderArchived(id, false)).finally(() => setRestoring(null));
  };

  return (
    <View style={{ gap: 10 }}>
      <Text style={s.h2}>아카이브된 폴더</Text>
      <View style={[s.box, { gap: 12 }]}>
        {archived.length === 0 ? (
          <Text style={s.muted}>
            아카이브한 폴더가 없어요. 폴더를 길게 누르거나 폴더 관리에서 아카이브하면 라이브러리와 오늘의 학습에서 숨겨지고, 여기서 다시 되살릴 수 있어요.
          </Text>
        ) : (
          archived.map((folder, index) => (
            <View
              key={folder.id}
              style={[
                s.row,
                { flexWrap: 'nowrap', gap: 12 },
                index > 0 && { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
              ]}
            >
              <CollectionIcon kind="folder" color={folder.color} icon={folder.icon} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text numberOfLines={1} style={[s.text, { fontWeight: '600' }]}>{folder.title}</Text>
                <Text numberOfLines={1} style={s.label}>
                  학습 세트 {sets.filter((set) => set.folderId === folder.id).length}개 ·{' '}
                  {new Date(folder.archivedAt!).toLocaleDateString('ko-KR')} 아카이브
                </Text>
              </View>
              <View style={{ flexShrink: 0 }}>
                <Button
                  title="되살리기"
                  icon="unarchive"
                  tone="secondary"
                  busy={restoring === folder.id}
                  onPress={() => restore(folder.id)}
                />
              </View>
            </View>
          ))
        )}
      </View>
    </View>
  );
}
