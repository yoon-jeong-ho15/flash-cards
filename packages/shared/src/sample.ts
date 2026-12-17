/** The starter set offered on an empty dashboard. */
export const travelSample = {
  title: '하루 6개, 여행 영어',
  description: '여행에서 바로 쓰는 표현으로 첫 학습을 시작해 보세요.',
  cards: [
    ['Where is the nearest station?', '가장 가까운 역이 어디인가요?'],
    ['Could I see the menu, please?', '메뉴를 볼 수 있을까요?'],
    ['I would like to check in.', '체크인하고 싶어요.'],
    ['How much is this?', '이것은 얼마인가요?'],
    ['Can I pay by card?', '카드로 결제할 수 있나요?'],
    ['Thank you for your help.', '도와주셔서 감사합니다.'],
  ].map(([front, back]) => ({
    termRichText: `<p>${front}</p>`,
    definitionRichText: `<p>${back}</p>`,
  })),
};
