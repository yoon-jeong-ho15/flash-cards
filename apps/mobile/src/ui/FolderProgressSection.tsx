import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { folderProgress, type FolderProgress } from '@flashcards/types';
import { Icon } from './Icon';
import type { Navigation } from './navigation';
import { radius, useUI } from './theme';
import { Text } from './Typography';
import { useFolderGroups } from './useFolderGroups';

function Row({ row: { title, recall, seen, seenPercent } }: { row: FolderProgress }) {
  const { colors, s } = useUI();
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
      <Text style={[s.text, { fontWeight: '600' }]}>{title}</Text>
      <View style={[s.row, { columnGap: 12, rowGap: 2 }]}>
        {recall !== undefined && <Text style={s.label}>{recall}</Text>}
        <Text style={s.label}>{seen}</Text>
      </View>
      {/* The numbers above say the same, so the bar is only for the eye. */}
      <View style={{ height: 6, borderRadius: radius.pill, backgroundColor: colors.track, overflow: 'hidden' }}>
        <View style={{ height: 6, width: `${seenPercent}%`, borderRadius: radius.pill, backgroundColor: colors.primary }} />
      </View>
    </View>
  );
}

/** The account tab's folders in the order of the today tab, each with its recall and the share of cards seen. */
export function FolderProgressSection({ now, nav }: { now: number; nav: Navigation }) {
  const { colors, s } = useUI();
  const groups = useFolderGroups();
  const rows = useMemo(() => folderProgress(groups, now), [groups, now]);
  if (rows.length === 0) return null;

  return (
    <View style={{ gap: 10 }}>
      <Text style={s.h2}>폴더별 진도</Text>
      <View style={[s.box, { gap: 0, paddingVertical: 4 }]}>
        {rows.map((row, index) => {
          const { key, folderId, title, recall, seen } = row;
          const line = [
            s.row,
            { flexWrap: 'nowrap' as const, gap: 12, paddingVertical: 12 },
            index > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
          ];
          return folderId ? (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={[title, recall, seen].filter(Boolean).join(', ')}
              onPress={() => nav.go({ type: 'folder', folderId })}
              style={({ pressed }) => [line, pressed && { opacity: 0.6 }]}
            >
              <Row row={row} />
              <Icon name="chevron" size={20} color={colors.muted} />
            </Pressable>
          ) : (
            <View key={key} accessible style={[line, { paddingRight: 32 }]}>
              <Row row={row} />
            </View>
          );
        })}
      </View>
    </View>
  );
}
