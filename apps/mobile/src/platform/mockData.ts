import type { FlashcardStore } from '../core/store';

interface MockFolder { title: string; description: string; sets: Array<{ title: string; cards: Array<[string, string]> }> }
export const mockFolders: MockFolder[] = [
  { title: '영어 회화', description: '여행과 일상에서 바로 쓰는 표현', sets: [
    { title: '여행 영어', cards: [
      ['Where is the nearest station?', '가장 가까운 역이 어디인가요?'], ['Could I see the menu, please?', '메뉴를 볼 수 있을까요?'],
      ['I would like to check in.', '체크인하고 싶어요.'], ['How much is this?', '이것은 얼마인가요?'], ['Can I pay by card?', '카드로 결제할 수 있나요?'],
      ['Could you take a photo of us?', '저희 사진을 찍어 주실 수 있나요?'], ['Is breakfast included?', '아침 식사가 포함되어 있나요?'],
      ['I have a reservation.', '예약했어요.'], ['Where can I buy a ticket?', '표는 어디에서 살 수 있나요?'], ['Thank you for your help.', '도와주셔서 감사합니다.'],
    ] },
    { title: '일상 대화', cards: [
      ['How was your day?', '오늘 하루 어땠어요?'], ['What do you do for fun?', '취미가 뭐예요?'], ['That sounds great.', '좋은 생각이네요.'],
      ['See you tomorrow.', '내일 봐요.'], ['Take your time.', '천천히 하세요.'], ['Let me know.', '알려 주세요.'], ['No worries.', '괜찮아요.'],
      ['I am on my way.', '가는 중이에요.'], ['It is up to you.', '당신이 결정하세요.'], ['Have a nice weekend.', '좋은 주말 보내세요.'],
    ] },
    { title: '업무 표현', cards: [
      ['Could we reschedule the meeting?', '회의 일정을 변경할 수 있을까요?'], ['I will get back to you.', '확인 후 다시 연락드리겠습니다.'],
      ['Please find the attached file.', '첨부 파일을 확인해 주세요.'], ['What is the deadline?', '마감일이 언제인가요?'],
      ['Let us move on to the next topic.', '다음 주제로 넘어갑시다.'], ['Could you clarify that?', '그 부분을 좀 더 설명해 주시겠어요?'],
      ['I agree with your suggestion.', '제안에 동의합니다.'], ['Thank you for your feedback.', '의견 주셔서 감사합니다.'],
      ['Let me check my schedule.', '일정을 확인해 보겠습니다.'], ['Please keep me updated.', '진행 상황을 계속 알려 주세요.'],
    ] },
  ] },
  { title: '프로그래밍', description: '웹 개발의 기본 개념 정리', sets: [
    { title: 'JavaScript 기초', cards: [
      ['const는 무엇을 선언하나요?', '재할당할 수 없는 변수를 선언합니다. 객체 내부 값의 변경까지 막지는 않습니다.'],
      ['let의 유효 범위는?', '블록 범위입니다.'], ['===와 ==의 차이는?', '===는 타입 변환 없이 비교하고, ==는 타입 변환을 할 수 있습니다.'],
      ['배열의 map은 무엇을 반환하나요?', '각 요소에 함수를 적용한 새 배열을 반환합니다.'], ['filter의 역할은?', '조건을 만족하는 요소로 새 배열을 만듭니다.'],
      ['Promise의 세 가지 상태는?', 'pending, fulfilled, rejected입니다.'], ['async 함수는 무엇을 반환하나요?', '항상 Promise를 반환합니다.'],
      ['클로저란?', '함수가 생성될 때의 외부 렉시컬 환경에 접근하는 기능입니다.'], ['JSON.parse는 무엇을 하나요?', 'JSON 문자열을 JavaScript 값으로 변환합니다.'],
      ['스프레드 문법으로 객체를 복사하면 깊은 복사인가요?', '아니요. 중첩 객체의 참조는 공유하는 얕은 복사입니다.'],
    ] },
    { title: '웹 개발 용어', cards: [
      ['HTML의 역할은?', '웹 문서의 구조와 의미를 표현합니다.'], ['CSS의 역할은?', '문서의 모양과 배치를 지정합니다.'],
      ['HTTP란?', '클라이언트와 서버가 요청과 응답을 주고받는 통신 규약입니다.'], ['URL이란?', '웹 자원의 위치를 나타내는 주소입니다.'],
      ['DOM이란?', '문서를 객체 트리로 표현한 모델입니다.'], ['API란?', '프로그램 사이의 상호작용을 위한 인터페이스입니다.'],
      ['반응형 웹이란?', '화면 크기 등에 맞춰 레이아웃이 달라지는 웹입니다.'], ['프론트엔드의 역할은?', '사용자가 보고 상호작용하는 화면과 동작을 구현합니다.'],
      ['백엔드의 역할은?', '서버에서 데이터 처리와 인증 등의 기능을 담당합니다.'], ['버전 관리란?', '파일의 변경 이력을 기록하고 관리하는 작업입니다.'],
    ] },
  ] },
  { title: '한국사', description: '시대별 주요 인물과 사건', sets: [
    { title: '삼국 시대', cards: [
      ['고구려를 세운 인물은?', '주몽입니다.'], ['백제를 세운 인물은?', '온조입니다.'], ['신라를 세운 인물은?', '박혁거세입니다.'],
      ['백제의 전성기를 이끈 4세기 왕은?', '근초고왕입니다.'], ['고구려의 영토를 크게 넓힌 왕은?', '광개토대왕입니다.'],
      ['고구려의 수도를 평양으로 옮긴 왕은?', '장수왕입니다.'], ['신라의 한강 유역 진출을 이끈 왕은?', '진흥왕입니다.'],
      ['백제가 멸망한 해는?', '660년입니다.'], ['고구려가 멸망한 해는?', '668년입니다.'], ['신라의 신분 제도는?', '골품제입니다.'],
    ] },
    { title: '고려 시대', cards: [
      ['고려를 세운 인물은?', '왕건입니다.'], ['고려가 건국된 해는?', '918년입니다.'], ['고려의 수도는?', '개경입니다.'],
      ['노비안검법을 실시한 왕은?', '광종입니다.'], ['고려에서 과거제를 처음 실시한 왕은?', '광종입니다.'],
      ['서희의 외교 담판으로 확보한 지역은?', '강동 6주입니다.'], ['귀주 대첩을 이끈 장군은?', '강감찬입니다.'],
      ['삼국사기를 편찬한 대표 인물은?', '김부식입니다.'], ['삼국유사를 쓴 승려는?', '일연입니다.'], ['팔만대장경을 보관하는 사찰은?', '해인사입니다.'],
    ] },
    { title: '조선 시대', cards: [
      ['조선을 세운 인물은?', '이성계입니다.'], ['조선이 건국된 해는?', '1392년입니다.'], ['훈민정음을 창제한 왕은?', '세종입니다.'],
      ['훈민정음이 반포된 해는?', '1446년입니다.'], ['조선의 기본 법전은?', '경국대전입니다.'], ['임진왜란이 시작된 해는?', '1592년입니다.'],
      ['한산도 대첩을 이끈 인물은?', '이순신입니다.'], ['수원 화성을 건설한 왕은?', '정조입니다.'], ['동의보감을 편찬한 인물은?', '허준입니다.'],
      ['대동법을 처음 시행한 왕은?', '광해군입니다.'],
    ] },
  ] },
  { title: '세계 지리', description: '나라와 수도, 자연환경 알아보기', sets: [
    { title: '나라와 수도', cards: [
      ['프랑스의 수도는?', '파리입니다.'], ['독일의 수도는?', '베를린입니다.'], ['이탈리아의 수도는?', '로마입니다.'], ['스페인의 수도는?', '마드리드입니다.'],
      ['캐나다의 수도는?', '오타와입니다.'], ['호주의 수도는?', '캔버라입니다.'], ['브라질의 수도는?', '브라질리아입니다.'],
      ['이집트의 수도는?', '카이로입니다.'], ['일본의 수도는?', '도쿄입니다.'], ['태국의 수도는?', '방콕입니다.'],
    ] },
    { title: '자연 지리', cards: [
      ['세계에서 면적이 가장 큰 대양은?', '태평양입니다.'], ['세계에서 면적이 가장 큰 대륙은?', '아시아입니다.'],
      ['적도의 위도는?', '0도입니다.'], ['본초 자오선의 경도는?', '0도입니다.'], ['히말라야산맥이 있는 대륙은?', '아시아입니다.'],
      ['사하라 사막이 있는 대륙은?', '아프리카입니다.'], ['안데스산맥이 있는 대륙은?', '남아메리카입니다.'],
      ['아마존강이 흐르는 대륙은?', '남아메리카입니다.'], ['지중해 북쪽에 있는 대륙은?', '유럽입니다.'], ['남극점의 위도는?', '남위 90도입니다.'],
    ] },
  ] },
  { title: '기초 과학', description: '물리와 화학, 생물의 기본 개념', sets: [
    { title: '물리 기초', cards: [
      ['힘의 SI 단위는?', '뉴턴(N)입니다.'], ['에너지의 SI 단위는?', '줄(J)입니다.'], ['전류의 SI 단위는?', '암페어(A)입니다.'],
      ['전압의 SI 단위는?', '볼트(V)입니다.'], ['저항의 SI 단위는?', '옴(Ω)입니다.'], ['속력은 어떻게 구하나요?', '이동 거리를 걸린 시간으로 나눕니다.'],
      ['가속도란?', '단위 시간당 속도의 변화량입니다.'], ['관성이란?', '물체가 현재의 운동 상태를 유지하려는 성질입니다.'],
      ['소리는 진공에서 전달되나요?', '아니요. 소리는 전달 매질이 필요합니다.'], ['빛은 진공에서 전달되나요?', '네. 빛은 진공에서도 전달됩니다.'],
    ] },
    { title: '화학 기초', cards: [
      ['물의 화학식은?', 'H₂O입니다.'], ['이산화탄소의 화학식은?', 'CO₂입니다.'], ['산소의 원소 기호는?', 'O입니다.'],
      ['탄소의 원소 기호는?', 'C입니다.'], ['철의 원소 기호는?', 'Fe입니다.'], ['금의 원소 기호는?', 'Au입니다.'],
      ['원자핵을 이루는 입자는?', '양성자와 중성자입니다. 단, 보통의 수소 원자핵에는 중성자가 없습니다.'],
      ['전자는 어떤 전하를 띠나요?', '음전하를 띱니다.'], ['원자 번호는 무엇을 나타내나요?', '원자핵의 양성자 수입니다.'],
      ['동위원소란?', '양성자 수는 같고 중성자 수가 다른 원자입니다.'],
    ] },
    { title: '생물 기초', cards: [
      ['생물의 구조와 기능을 이루는 기본 단위는?', '세포입니다.'], ['광합성이 주로 일어나는 세포 소기관은?', '엽록체입니다.'],
      ['세포 호흡에서 ATP 생산에 중요한 소기관은?', '미토콘드리아입니다.'], ['DNA의 역할은?', '유전 정보를 저장합니다.'],
      ['DNA의 네 가지 염기는?', '아데닌, 티민, 구아닌, 사이토신입니다.'], ['식물 세포벽의 주요 성분은?', '셀룰로스입니다.'],
      ['혈액에서 산소를 운반하는 세포는?', '적혈구입니다.'], ['생태계의 생산자 예시는?', '식물과 조류처럼 스스로 유기물을 만드는 생물입니다.'],
      ['먹이 사슬이란?', '생물 사이의 먹고 먹히는 관계를 연결한 것입니다.'], ['분해자의 역할은?', '죽은 생물과 배설물 등의 유기물을 분해합니다.'],
    ] },
  ] },
  { title: '문화와 상식', description: '예술과 생활 속 다양한 지식', sets: [
    { title: '음악 용어', cards: [
      ['피아노(p)라는 셈여림 표시는?', '여리게 연주하라는 뜻입니다.'], ['포르테(f)라는 셈여림 표시는?', '세게 연주하라는 뜻입니다.'],
      ['크레셴도란?', '점점 세게 연주하는 것입니다.'], ['데크레셴도란?', '점점 여리게 연주하는 것입니다.'],
      ['알레그로란?', '빠르게 연주하라는 뜻입니다.'], ['아다지오란?', '느리게 연주하라는 뜻입니다.'], ['스타카토란?', '음을 짧게 끊어 연주하는 것입니다.'],
      ['레가토란?', '음을 부드럽게 이어 연주하는 것입니다.'], ['옥타브란?', '주파수가 두 배 관계인 두 음 사이의 간격입니다.'], ['박자표 3/4의 뜻은?', '4분음표를 한 박으로 하여 한 마디에 세 박이 있다는 뜻입니다.'],
    ] },
    { title: '미술 용어', cards: [
      ['초상화란?', '인물을 중심으로 그린 그림입니다.'], ['풍경화란?', '자연이나 도시 등의 경치를 그린 그림입니다.'],
      ['정물화란?', '과일, 꽃, 그릇 등 움직이지 않는 대상을 그린 그림입니다.'], ['자화상이란?', '작가가 자신의 모습을 그린 그림입니다.'],
      ['수채화란?', '물을 사용해 수채 물감으로 그린 그림입니다.'], ['유화란?', '기름을 매개로 하는 물감으로 그린 그림입니다.'],
      ['원근법이란?', '평면에서 공간의 깊이와 거리감을 표현하는 방법입니다.'], ['명암이란?', '빛에 따른 밝고 어두운 정도입니다.'],
      ['보색이란?', '색상환에서 서로 마주 보는 관계의 색입니다.'], ['콜라주란?', '종이나 사진 등 여러 재료를 붙여 구성하는 기법입니다.'],
    ] },
  ] },
];

export const mockRootSet = {
  title: '가볍게 푸는 상식',
  description: '폴더에 속하지 않은 테스트용 학습 세트 · 카드 10장',
  cards: [
    ['일주일은 며칠인가요?', '7일입니다.'], ['1년은 몇 개월인가요?', '12개월입니다.'],
    ['1시간은 몇 분인가요?', '60분입니다.'], ['1분은 몇 초인가요?', '60초입니다.'],
    ['삼각형의 내각의 합은?', '평면에서 180도입니다.'], ['정사각형의 네 변은 어떤 관계인가요?', '네 변의 길이가 모두 같습니다.'],
    ['1미터는 몇 센티미터인가요?', '100센티미터입니다.'], ['1킬로그램은 몇 그램인가요?', '1,000그램입니다.'],
    ['무지개를 흔히 몇 가지 색으로 표현하나요?', '일곱 가지 색으로 표현합니다.'], ['태양계에서 지구의 바로 바깥쪽 궤도를 도는 행성은?', '화성입니다.'],
  ],
};

const DAY_MS = 86400000;

/** Apply each seed version once and preserve later user edits/deletions. */
export async function seedMockData(store: FlashcardStore, uid: string) {
  const session = store.getState().session;
  const active = () => store.getState().user?.uid === uid && store.getState().session === session;
  const version = store.getState().preferences.mockDataVersion || 0;
  if (!active() || version >= 2) return;
  if (version < 1) {
    for (const folder of mockFolders) {
      if (!active()) return;
      const folderId = store.getState().folders.find(f => f.title === folder.title)?.id
        || await store.saveFolder(undefined, folder.title, folder.description);
      for (const [index, cardSet] of folder.sets.entries()) {
        if (!active()) return;
        if (store.getState().sets.some(s => s.folderId === folderId && s.title === cardSet.title)) continue;
        const setId = await store.saveSet(undefined, { title: cardSet.title, folderId, description: `${folder.title} · 테스트용 예시 카드 10장` },
          cardSet.cards.map(([front, back]) => ({ termRichText: `<p>${front}</p>`, definitionRichText: `<p>${back}</p>` })));
        // Spread memories so the three recall levels show up: a forgetting, a fading and a remembered set.
        const [stability, ageDays] = [[2, 120], [10, 20], [30, 0]][index] ?? [10, 20];
        for (const [cardIndex, card] of store.getState().cards.filter(c => c.setId === setId).entries()) {
          if (!active()) return;
          const lastReview = Date.now() - (ageDays + cardIndex) * DAY_MS;
          await store.updateCard(card.id, { memory: { stability, difficulty: 5, due: lastReview + stability * DAY_MS, lastReview, reps: 2, lapses: 0 } });
        }
      }
    }
    if (!active()) return;
    await store.setPreferences({ mockDataVersion: 1 });
  }
  if (!active()) return;
  if (!store.getState().sets.some(s => !s.folderId && s.title === mockRootSet.title)) {
    await store.saveSet(undefined, { title: mockRootSet.title, description: mockRootSet.description, folderId: null },
      mockRootSet.cards.map(([front, back]) => ({ termRichText: `<p>${front}</p>`, definitionRichText: `<p>${back}</p>` })));
  }
  if (active()) await store.setPreferences({ mockDataVersion: 2 });
}
