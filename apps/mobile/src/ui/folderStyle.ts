import type { FolderTone } from '@flashcards/shared';
import type { IconName } from './Icon';

/** Low-saturation folder colors; mid-tones so they stay readable in light and dark themes. */
export const folderColors = [
  { key: 'slate', label: '슬레이트', hex: '#7C8798' },
  { key: 'blue', label: '더스티 블루', hex: '#7E96B5' },
  { key: 'teal', label: '그레이 틸', hex: '#7A9E9C' },
  { key: 'sage', label: '세이지', hex: '#85A08B' },
  { key: 'sand', label: '샌드', hex: '#B5A07A' },
  { key: 'clay', label: '클레이', hex: '#B58E7C' },
  { key: 'rose', label: '더스티 로즈', hex: '#B08A95' },
  { key: 'mauve', label: '모브', hex: '#9A8AB0' },
] as const satisfies readonly { key: FolderTone; label: string; hex: string }[];

export const folderIcons = [
  'folder', 'book', 'graduation', 'languages', 'flask', 'code',
  'globe', 'lightbulb', 'briefcase', 'music', 'star', 'heart',
  'palette', 'camera', 'gamepad', 'dumbbell', 'utensils', 'plane', 'car', 'calculator', 'microscope', 'atom', 'pentool', 'newspaper', 'scale', 'landmark', 'leaf', 'sun', 'moon', 'coffee', 'cart', 'stethoscope', 'trophy', 'rocket', 'brain', 'clock', 'calendar', 'map', 'bookmark', 'flag', 'gift', 'pawprint',
] as const satisfies readonly IconName[];

export type FolderIconName = (typeof folderIcons)[number];

export const folderColorHex = (key?: string) => folderColors.find((c) => c.key === key)?.hex;
export const folderIconName = (key?: string): IconName =>
  (folderIcons as readonly string[]).includes(key || '') ? (key as FolderIconName) : 'folder';

/** Accent-derived colors for the folder icon, resting border, pressed fill and pressed border (8-digit hex alpha). */
export const folderAccent = (key?: string) => {
  const hex = folderColorHex(key);
  return hex ? { icon: hex, iconBg: `${hex}2E`, border: `${hex}66`, pressedFill: `${hex}29`, pressedBorder: `${hex}B3` } : undefined;
};
