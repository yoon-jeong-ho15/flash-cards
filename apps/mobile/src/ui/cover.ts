import { coverGlyph, coverIndex } from '@flashcards/shared';
import { useUI } from './theme';

// Soft cover colors give each set an identity while the UI itself stays neutral.
const covers = {
  light: ['#FDE3CF', '#DCE8FF', '#DDF2DF', '#FFF0BF', '#EDE4FF', '#FCE1EA'],
  dark: ['#4A3426', '#26344D', '#263D2B', '#433A1E', '#352C4D', '#46283A'],
};

/** A stable cover color for a set, matched to the current theme. */
export function coverColor(id: string, dark: boolean) {
  return (dark ? covers.dark : covers.light)[coverIndex(id)];
}

export { coverGlyph };

export function useCover(id: string) {
  const { dark } = useUI();
  return coverColor(id, dark);
}
