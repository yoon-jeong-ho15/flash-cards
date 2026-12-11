import { coverGlyph, coverIndex } from '@flashcards/shared';
/** A stable soft cover color for a set (same index as the mobile app), adapting to the theme via CSS variables. */
export const coverColor = (id: string) => `rgb(var(--cover-${coverIndex(id)}))`;

export { coverGlyph };
