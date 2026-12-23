import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { folderTones, NEUTRAL_TONE } from '@flashcards/shared';
import {
  TODAY_BUNDLE_LABEL, todayFolders, type MoreKind, type TodayBlock, type TodayBlockKey, type TodayBundleKind, type TodayFolder,
} from '@flashcards/types';
import { useStore } from '../platform/runtime';
import { folderIconName } from './folderStyle';
import { Icon, type IconName } from './Icon';
import { useBusyAction } from './kit';
import type { Navigation, Route } from './navigation';
import { tonePalettes, type TonePalette } from './palette';
import { radius, useUI } from './theme';
import { Text } from './Typography';
import { useScreenNow } from './useScreenNow';
import { useTodayPicks } from './useTodayPicks';

/** Every bundle starts straight in a quiz: 항목 모두 고르기 for `list`, 4지선다 for the others. */
export const todayStart = (group: string, bundle: TodayBundleKind): Route => ({ type: 'today-quiz', group, bundle });

const BLOCK_ICON = { review: 'repeat', fresh: 'sparkles' } as const satisfies Record<TodayBlockKey, IconName>;

interface TodayPanelProps {
  folder: string;
  block: TodayBlock;
  tone: TonePalette;
  busy: boolean;
  onStart: (bundle: TodayBundleKind) => void;
  onMore: (kind: MoreKind) => void;
}

/** One block of a folder: how many cards are left, a button per quiz, and "더 풀기" once it is done. */
function TodayPanel({ folder, block, tone, busy, onStart, onMore }: TodayPanelProps) {
  const { colors, s } = useUI();
  const { key, title, total, left, done, status, note, bundles, more } = block;
  return (
    <View style={[styles.panel, { backgroundColor: colors.card }]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name={BLOCK_ICON[key]} size={18} color={tone.accent} />
            <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{title}</Text>
          </View>
          <Text style={s.muted}>{status}</Text>
          {note && <Text style={s.muted}>{note}</Text>}
        </View>
        {done ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="check" size={20} color={tone.accent} />
            <Text style={{ fontSize: 18, lineHeight: 32, fontWeight: '700', color: tone.accent }}>완료</Text>
          </View>
        ) : (
          <Text style={[styles.count, { color: colors.ink }]}>
            {left}
            <Text style={{ fontSize: 16, letterSpacing: 0, color: colors.ink }}>장</Text>
          </Text>
        )}
      </View>
      <View accessibilityRole="progressbar" accessibilityLabel={`${folder} ${title} 진행`} accessibilityValue={{ min: 0, max: total, now: total - left }}
        style={[styles.track, { backgroundColor: tone.track }]}>
        <View style={{ width: `${((total - left) / total) * 100}%`, height: '100%', borderRadius: radius.pill, backgroundColor: tone.accent }} />
      </View>
      <View style={{ gap: 8 }}>
        {bundles.map(({ kind, label, action, done: bundleDone }) => {
          const color = bundleDone ? tone.accent : tone.onAccent;
          return (
            <Pressable
              key={kind}
              accessibilityRole="button"
              accessibilityLabel={`${folder} ${TODAY_BUNDLE_LABEL[kind]} ${action}`}
              onPress={() => onStart(kind)}
              style={({ pressed }) => [styles.button, { backgroundColor: bundleDone ? tone.tint : tone.accent, opacity: pressed ? 0.85 : 1 }]}
            >
              <Text numberOfLines={1} style={[styles.buttonText, { flex: 1, color }]}>{label}</Text>
              <Text style={[styles.buttonText, { color }]}>{action}</Text>
              <Icon name={bundleDone ? 'rotate' : 'play'} size={18} color={color} />
            </Pressable>
          );
        })}
        {more && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${folder} ${TODAY_BUNDLE_LABEL[more.kind]} ${more.label}`}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => onMore(more.kind)}
            style={({ pressed }) => [styles.button, { backgroundColor: tone.accent, opacity: pressed || busy ? 0.85 : 1 }]}
          >
            <Text style={[styles.buttonText, { flex: 1, color: tone.onAccent }]}>{more.label}</Text>
            <Icon name="plus" size={18} color={tone.onAccent} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

interface FolderSectionProps extends Omit<TodayPanelProps, 'folder' | 'block'> {
  folder: TodayFolder;
  icon: IconName;
}

/** A folder's whole day on one surface in the folder's color, so it never blends into the next folder. */
function FolderSection({ folder: { title, blocks }, icon, tone, ...panel }: FolderSectionProps) {
  const { colors } = useUI();
  const left = blocks.reduce((sum, block) => sum + block.left, 0);
  return (
    <View style={[styles.folder, { backgroundColor: tone.tint }]}>
      <View style={styles.folderHeader}>
        <View style={[styles.folderIcon, { backgroundColor: tone.accent }]}>
          <Icon name={icon} size={20} color={tone.onAccent} />
        </View>
        <Text accessibilityRole="header" style={[styles.folderTitle, { color: colors.ink }]}>{title}</Text>
        <Text style={{ fontSize: 14, lineHeight: 20, fontWeight: '700', color: tone.accent }}>{left ? `${left}장 남음` : '오늘 완료'}</Text>
      </View>
      {blocks.map((block) => <TodayPanel key={block.key} folder={title} block={block} tone={tone} {...panel} />)}
    </View>
  );
}

/** The whole today tab: each folder's reviews and new cards. */
export function TodayBundles({ nav }: { nav: Navigation }) {
  const { s, dark } = useUI();
  // Archived folders count too, so archiving one does not recolor the rest.
  const { folders: allFolders } = useStore();
  const tones = useMemo(() => folderTones(allFolders), [allFolders]);
  const { picks, groups, addMore } = useTodayPicks();
  const now = useScreenNow();
  const [busy, run] = useBusyAction();
  const folders = useMemo(() => (picks ? todayFolders(picks, groups, now) : []), [picks, groups, now]);
  if (!picks) return null;
  return (
    <>
      {folders.length === 0 && (
        <View style={s.box}><Text style={s.muted}>오늘 볼 카드가 없어요. 폴더 설정에서 하루 장수를 확인해 보세요.</Text></View>
      )}
      {folders.map((folder) => (
        <FolderSection
          key={folder.key}
          folder={folder}
          icon={folderIconName(allFolders.find(({ id }) => id === folder.key)?.icon)}
          tone={tonePalettes[dark ? 'dark' : 'light'][tones.get(folder.key) ?? NEUTRAL_TONE]}
          busy={busy}
          onStart={(bundle) => nav.go(todayStart(folder.key, bundle))}
          onMore={(kind) => { void run(async () => { if (await addMore(folder.key, kind)) nav.go(todayStart(folder.key, kind)); }); }}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  folder: { borderRadius: radius.sheet, padding: 12, gap: 8, marginBottom: 4 },
  folderHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 4 },
  folderIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  folderTitle: { flex: 1, fontSize: 20, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4 },
  panel: { borderRadius: 20, padding: 16, gap: 12 },
  title: { fontSize: 15, lineHeight: 24, fontWeight: '700' },
  count: { fontSize: 32, lineHeight: 40, fontWeight: '700', letterSpacing: -1 },
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  button: { minHeight: 44, borderRadius: radius.control, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
  buttonText: { fontSize: 15, fontWeight: '700' },
});
