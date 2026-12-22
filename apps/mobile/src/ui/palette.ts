import type { FolderTone } from '@flashcards/shared';

// Neutral surfaces with a single iris accent. Green and orange are reserved for learning feedback
// (remembered / review again) and warnings; sets get their color from their covers (see cover.ts).
export const lightColors = {
  bg: "#F6F6F4",
  studyBg: "#EFEEF9",
  card: "#FFFFFF",
  ink: "#17171C",
  muted: "#64646E",
  icon: "#7A7A85",
  iconBg: "#EFEFEC",
  subtle: "#EFEFEC",
  track: "#E6E6E2",
  border: "#E9E9E5",
  input: "#D9D9D3",
  shadow: "#17171C0F",
  shadowSoft: "#17171C0A",
  overlay: "#0B0B1073",
  primary: "#4F46E5",
  onPrimary: "#FFFFFF",
  primaryPressed: "#4338CA",
  pale: "#ECEBFC",
  tint: "#F6F5FF",
  accentBorder: "#CFCBF7",
  ring: "#4F46E533",
  /** Neutral informational tone (sync state, code). */
  info: "#4B4B57",
  infoBg: "#EFEFEC",
  /** Warnings and cards to review again. */
  warm: "#B5400B",
  warmBg: "#FFF1E8",
  success: "#0F7B5F",
  onSuccess: "#FFFFFF",
  successBg: "#E4F4EE",
  successBorder: "#B9E0D2",
  red: "#BC3B55",
  dangerBg: "#FCEEF1",
  caution: "#926400",
  cautionBg: "#FFF5D2",
  highlight: "#F8E7B5",
  highlightInk: "#785319",
};

export const darkColors: typeof lightColors = {
  bg: "#111113",
  studyBg: "#1D1C2B",
  card: "#1C1C21",
  ink: "#F2F2F5",
  muted: "#A9A9B3",
  icon: "#9F9FAA",
  iconBg: "#2A2A30",
  subtle: "#26262B",
  track: "#34343A",
  border: "#2C2C32",
  input: "#45454D",
  shadow: "#00000040",
  shadowSoft: "#00000033",
  overlay: "#000000A6",
  primary: "#ABA4FF",
  onPrimary: "#1B1640",
  primaryPressed: "#958CFF",
  pale: "#2D2A45",
  tint: "#232136",
  accentBorder: "#4F4877",
  ring: "#ABA4FF33",
  info: "#C9C9D1",
  infoBg: "#26262B",
  warm: "#F2A877",
  warmBg: "#33241C",
  success: "#5FD0B1",
  onSuccess: "#0F2B24",
  successBg: "#17332C",
  successBorder: "#2D5A4D",
  red: "#F298AC",
  dangerBg: "#3B2533",
  caution: "#F0C45A",
  cautionBg: "#342C14",
  highlight: "#514126",
  highlightInk: "#F4D48D",
};
export type Palette = typeof lightColors;

export interface TonePalette {
  /** The folder's surface. */
  tint: string;
  /** Progress track and quiet buttons. */
  track: string;
  /** Icon, progress and main buttons. */
  accent: string;
  onAccent: string;
}

/** Folder colors of the today tab. Mirrors `data-tone` in apps/web/src/index.css. */
export const tonePalettes: Record<'light' | 'dark', Record<FolderTone, TonePalette>> = {
  light: {
    slate: { tint: "#E9ECF1", track: "#D3D9E2", accent: "#4F5B6E", onAccent: "#FFFFFF" },
    blue: { tint: "#E0EAF7", track: "#C3D5EC", accent: "#2F5F99", onAccent: "#FFFFFF" },
    teal: { tint: "#DCEFEE", track: "#B9DCDA", accent: "#1F6B68", onAccent: "#FFFFFF" },
    sage: { tint: "#E2F0E2", track: "#C2DDC3", accent: "#3B6B43", onAccent: "#FFFFFF" },
    sand: { tint: "#F8EDCF", track: "#EAD8A3", accent: "#7A5A0F", onAccent: "#FFFFFF" },
    clay: { tint: "#FBE5D8", track: "#F0C9B3", accent: "#9A4A26", onAccent: "#FFFFFF" },
    rose: { tint: "#FAE3E9", track: "#EFC4CF", accent: "#9C3D5A", onAccent: "#FFFFFF" },
    mauve: { tint: "#ECE5F8", track: "#D5C8EE", accent: "#66479E", onAccent: "#FFFFFF" },
  },
  dark: {
    slate: { tint: "#24282F", track: "#3B424D", accent: "#AEBACB", onAccent: "#1A1E25" },
    blue: { tint: "#1D2A3B", track: "#33496A", accent: "#93BCEB", onAccent: "#0F1E30" },
    teal: { tint: "#1A2F2E", track: "#2E504E", accent: "#84CCC7", onAccent: "#0C2423" },
    sage: { tint: "#203022", track: "#38533B", accent: "#9CCFA2", onAccent: "#10240F" },
    sand: { tint: "#332B17", track: "#574A28", accent: "#E0C26E", onAccent: "#271E05" },
    clay: { tint: "#38261D", track: "#5E4030", accent: "#F0A883", onAccent: "#2D1509" },
    rose: { tint: "#38222A", track: "#5E3946", accent: "#F0A0B5", onAccent: "#2F0F1A" },
    mauve: { tint: "#2C2440", track: "#493D69", accent: "#C0A8EE", onAccent: "#1D1236" },
  },
};
