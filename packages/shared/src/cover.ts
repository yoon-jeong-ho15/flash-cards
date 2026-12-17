/** Number of cover colors; both apps define a palette of this size. */
export const coverCount = 6;

const hash = (value: string) => {
  let result = 0;
  for (let i = 0; i < value.length; i++) result = (result * 31 + value.charCodeAt(i)) >>> 0;
  return result;
};

/** A stable palette index for a set, the same on web and mobile. */
export const coverIndex = (id: string) => hash(id) % coverCount;

/** One or two characters that stand for a set on its cover. */
export function coverGlyph(title: string) {
  const trimmed = title.trim();
  if (!trimmed) return '·';
  const latin = trimmed.match(/^[A-Za-z]{2}/);
  if (latin) return latin[0][0].toUpperCase() + latin[0][1].toLowerCase();
  return Array.from(trimmed)[0];
}
