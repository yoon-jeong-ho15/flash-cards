const hash = (value: string) => {
  let result = 0;
  for (let i = 0; i < value.length; i++) result = (result * 31 + value.charCodeAt(i)) >>> 0;
  return result;
};

/** A stable soft cover color for a set (same hash as the mobile app), adapting to the theme via CSS variables. */
export const coverColor = (id: string) => `rgb(var(--cover-${hash(id) % 6}))`;

/** One or two characters that stand for a set on its cover. */
export function coverGlyph(title: string) {
  const trimmed = title.trim();
  if (!trimmed) return '·';
  const latin = trimmed.match(/^[A-Za-z]{2}/);
  if (latin) return latin[0][0].toUpperCase() + latin[0][1].toLowerCase();
  return Array.from(trimmed)[0];
}

export const travelSample = [
  ['Where is the nearest station?', '가장 가까운 역이 어디인가요?'],
  ['Could I see the menu, please?', '메뉴를 볼 수 있을까요?'],
  ['I would like to check in.', '체크인하고 싶어요.'],
  ['How much is this?', '이것은 얼마인가요?'],
  ['Can I pay by card?', '카드로 결제할 수 있나요?'],
  ['Thank you for your help.', '도와주셔서 감사합니다.'],
].map(([front, back]) => ({
  termRichText: `<p>${front}</p>`,
  definitionRichText: `<p>${back}</p>`,
}));
