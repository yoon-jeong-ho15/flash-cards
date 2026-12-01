import { useMemo } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import { useAppearance } from '../platform/appearance';
import { lightColors, darkColors, type Palette } from './palette';
export { type Palette } from './palette';
export const colors = lightColors;

/** Corner radii: controls (buttons, inputs), cards, bottom sheets, and fully rounded pills. */
export const radius = { control: 14, card: 18, sheet: 28, pill: 999 };

/** 4-point spacing scale. Prefer these over ad-hoc numbers for padding, margins, and gaps. */
export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 };

/** Type scale. Line heights stay on the 4-point grid; uiScale is applied by Typography. */
export const type = {
  display: { fontSize: 28, lineHeight: 36, letterSpacing: -0.8, fontWeight: '700' },
  title: { fontSize: 24, lineHeight: 32, letterSpacing: -0.6, fontWeight: '700' },
  h2: { fontSize: 17, lineHeight: 24, letterSpacing: -0.3, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 22 },
  muted: { fontSize: 13, lineHeight: 20 },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  caption: { fontSize: 11, lineHeight: 16, fontWeight: '500' },
} as const;

/**
 * Surfaces use one cue each: soft shadows in light mode, a hairline border in dark mode
 * (where shadows disappear). Never both.
 */
export const elevation = (colors: Palette) => colors === darkColors
  ? { none: 'none', low: 'none', card: 'none', raised: 'none' }
  : {
      none: 'none',
      low: `0px 1px 2px ${colors.shadow}`,
      card: `0px 1px 2px ${colors.shadow}, 0px 4px 14px ${colors.shadowSoft}`,
      raised: `0px 2px 4px ${colors.shadow}, 0px 12px 28px ${colors.shadowSoft}`,
    };
/** Border color for card surfaces; transparent where elevation already separates them. */
export const surfaceBorder = (colors: Palette) => colors === darkColors ? colors.border : 'transparent';

const createStyles = (colors: Palette) => {
  const shadow = elevation(colors);
  return StyleSheet.create({
    page: {
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
      paddingBottom: space.xxl,
      gap: space.lg,
      width: '100%',
      maxWidth: 720,
      alignSelf: 'center',
    },
    display: { ...type.display, color: colors.ink },
    title: { ...type.title, color: colors.ink },
    h2: { ...type.h2, color: colors.ink },
    text: { ...type.body, color: colors.ink },
    muted: { ...type.muted, color: colors.muted },
    label: { ...type.label, color: colors.muted },
    caption: { ...type.caption, color: colors.muted },
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
    box: {
      backgroundColor: colors.card,
      borderColor: surfaceBorder(colors),
      borderWidth: 1,
      padding: space.lg,
      borderRadius: radius.card,
      boxShadow: shadow.card,
      gap: space.md,
    },
    input: {
      minHeight: 48,
      borderWidth: 1.5,
      borderColor: 'transparent',
      backgroundColor: colors.subtle,
      borderRadius: radius.control,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      color: colors.ink,
      fontSize: 15,
    },
    dock: {
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      backgroundColor: colors.card,
      boxShadow: `0px -1px 0px ${colors.border}, 0px -6px 20px ${colors.shadowSoft}`,
      gap: space.md,
    },
    error: { color: colors.red, fontSize: 14, lineHeight: 22 },
  });
};

export const s = createStyles(lightColors);
const lightStyles = s;
const darkStyles = createStyles(darkColors);
const lightElevation = elevation(lightColors);
const darkElevation = elevation(darkColors);
export function useUI() {
  const settings = useAppearance();
  const system = useColorScheme();
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && system === 'dark');
  return {
    colors: dark ? darkColors : lightColors,
    s: dark ? darkStyles : lightStyles,
    shadow: dark ? darkElevation : lightElevation,
    dark,
    uiScale: settings.uiScale,
  };
}
export function useThemedStyles<T>(factory: (colors: Palette) => T): T {
  const { colors } = useUI();
  return useMemo(() => factory(colors), [colors, factory]);
}
