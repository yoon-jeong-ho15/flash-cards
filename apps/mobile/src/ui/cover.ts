import { useUI } from './theme';

// Soft cover colors give each set an identity while the UI itself stays neutral.
const covers = {
  light: ['#FDE3CF', '#DCE8FF', '#DDF2DF', '#FFF0BF', '#EDE4FF', '#FCE1EA'],
  dark: ['#4A3426', '#26344D', '#263D2B', '#433A1E', '#352C4D', '#46283A'],
};

const hash = (value: string) => {
  let result = 0;
  for (let i = 0; i < value.length; i++) result = (result * 31 + value.charCodeAt(i)) >>> 0;
  return result;
};

/** A stable cover color for a set, matched to the current theme. */
export function coverColor(id: string, dark: boolean) {
  const palette = dark ? covers.dark : covers.light;
  return palette[hash(id) % palette.length];
}

/** One or two characters that stand for a set on its cover. */
export function coverGlyph(title: string) {
  const trimmed = title.trim();
  if (!trimmed) return '·';
  const latin = trimmed.match(/^[A-Za-z]{2}/);
  if (latin) return latin[0][0].toUpperCase() + latin[0][1].toLowerCase();
  return Array.from(trimmed)[0];
}

export function useCover(id: string) {
  const { dark } = useUI();
  return coverColor(id, dark);
}
