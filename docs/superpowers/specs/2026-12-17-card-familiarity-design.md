# 카드 친숙도 점수 설계

날짜: 2026-12-17 · 범위: 웹(`apps/web`), 모바일(`apps/mobile`), 공용(`packages/types`), Firestore 규칙

## 의도

카드마다 0–100의 친숙도 점수를 두고, 학습·퀴즈에서 맞히면 오르고 틀리면 내려가게 해서 내가 어떤 카드에 얼마나 익숙한지 보이게 한다. 다음 단계에서 점수가 낮은 카드를 "오늘의 학습"에 넣을 것이라, 그 선택에 쓸 수 있는 값이어야 한다.

이 점수가 지금의 `learned`(알아요 여부)를 대신한다. `learned`는 없앤다.

## 목표 / 비목표 / 실패 조건

- 목표
  - 카드 점수를 측정하고 저장하고 웹·모바일·클라우드 사이에 동기화한다.
  - 활동의 난이도를 반영한다. 리스트 고르기가 가장 어렵고, 4지선다가 쉽고, 학습의 알아요/다시 볼게요는 자기 판단이다.
  - `learned`를 쓰던 모든 화면을 점수 기준으로 바꾼다.
- 비목표
  - "오늘의 학습" 기능 자체
  - 시간이 지나면 점수가 떨어지는 망각 반영. 마지막 평가 시각만 저장해 두고 다음 단계에서 정한다.
  - 점수 가중치를 사용자가 조절하는 설정
- 실패 조건 (동작은 해도 실패로 본다)
  - 기존에 "알아요"로 표시해 둔 기록이 사라지는 것
  - 같은 카드를 연달아 답해서 점수를 쉽게 부풀릴 수 있는 것
  - 카드 내용을 수정하면 점수가 초기화되는 것
  - 구버전 모바일 앱의 동기화가 막혀 멈추는 것

## 접근 방법 (검토한 것과 선택)

1. **카드 문서에 점수 필드 추가 (선택).** `learned`의 "progress만 보내기" 동기화 경로와 Firestore 규칙을 점수 필드로 넓힌다. 이미 충돌 처리와 테스트가 있는 경로를 재사용하고, 카드를 삭제하면 점수도 함께 지워진다.
2. 별도 컬렉션(`flashcard_progress`). 카드와 분리되어 깔끔하지만, 두 플랫폼에 동기화 경로를 새로 만들어야 하고 삭제·오프라인 상황의 정합성을 새로 다뤄야 한다.
3. 답변 기록을 쌓고 점수는 계산. 가중치를 바꿔 다시 계산할 수 있지만 데이터가 계속 쌓이고 이번 범위로는 과하다.

사용자가 1번을 골랐다. 이미 검증된 동기화 구조를 그대로 쓰는 게 `learned`를 대체하는 가장 자연스러운 방법이라서다.

## 데이터

`Card`(`packages/types/src/index.ts`)에서 `learned: boolean`을 빼고 다음 두 필드를 넣는다.

```ts
/** 0–100 정수. 한 번도 평가하지 않은 카드는 없음(undefined). */
familiarity?: number;
/** 점수가 마지막으로 바뀐 시각 (epoch ms). 망각 반영과 "오늘의 학습"에 쓴다. */
familiarityAt?: number;
```

- **기존 데이터 이전:** 읽을 때 `familiarity`가 없고 `learned === true`면 75점(익숙함 경계)으로, 아니면 미평가로 본다. 클라우드 문서를 읽을 때(웹 `flashcardService`, 모바일 `platform/cloud.ts`)와 로컬 저장소를 읽을 때(웹 `accountStorage`, 모바일 store 로드) 모두 같은 공용 함수 `familiarityFromLegacy(data)`를 쓴다. `familiarityAt`은 비워 둔다.
- **카드 내용 수정:** 점수를 유지한다. 지금 `learned`를 넘겨주던 자리에서 `familiarity`와 `familiarityAt`을 넘겨준다(웹 `useSetEditor`, `cardSlice`; 모바일 `store.ts`의 카드 저장).
- **진행 초기화** (세트 상세의 기존 초기화 동작, 웹 `resetSetProgress`, 모바일 `resetProgress`): 세트 카드의 두 필드를 모두 지워 미평가로 되돌린다.

## 점수 계산 (`packages/types`, 순수 함수)

```ts
type FamiliarityEvent =
  | { kind: 'study'; known: boolean }        // 학습: 알아요 / 다시 볼게요
  | { kind: 'choice'; correct: boolean }      // 4지선다
  | { kind: 'list'; hits: number; total: number }; // 리스트 고르기: 고른 것 중 맞은 수 / 정답 수

applyFamiliarity(score: number | undefined, event: FamiliarityEvent): number
familiarityLevel(score: number | undefined): 'unrated' | 'unfamiliar' | 'learning' | 'familiar'
averageFamiliarity(cards): number   // 미평가는 0으로 계산
```

미평가 카드는 0점으로 보고 계산한다.

- **맞혔을 때:** `s + r × (100 − s)`
- **틀렸을 때:** `s − r × s`

| 이벤트 | 맞힘 r | 틀림 r |
|---|---|---|
| 리스트 고르기 (`hits === total`이면 맞힘) | 0.35 | 0.20 × (1 − hits/total) |
| 4지선다 | 0.20 | 0.40 |
| 학습 알아요 / 다시 볼게요 | 0.15 | 0.30 |

- 결과는 0–100 정수로 반올림한다. 맞혔는데 100 미만이면 최소 1점 오르고, 틀렸는데 0 초과면 최소 1점 내려간다. 반올림 때문에 점수가 멈춰 보이지 않게 하려는 것이다.
- 단계: 미평가 / 0–39 낯섦 / 40–74 익숙해지는 중 / 75–100 익숙함. 경계값은 공용 상수(`FAMILIARITY_LEARNING = 40`, `FAMILIARITY_FAMILIAR = 75`)로 둔다.
- 테스트(웹·모바일의 `node --test`)로 확인할 것: 각 이벤트의 오르내림, 0–100 범위 유지, 최소 1점 변화, 리스트 부분 정답, 미평가 처리, 단계 경계값, 평균 계산(미평가 = 0).

## 점수가 바뀌는 때

- **학습 (웹 `useStudySession`, 모바일 `Study.tsx`)**
  - "다시 볼게요"는 `study known:false` 후 다음 카드로 간다.
  - "알아요"는 더 이상 토글이 아니다. `study known:true` 후 다음 카드로 간다. 웹의 Enter 키도 같은 동작이다.
  - 한 라운드에서 카드마다 첫 평가만 점수에 반영한다. 같은 라운드에서 다시 누르면 점수는 그대로 두고 다음 카드로만 간다.
  - "다시 학습"으로 시작한 새 라운드에서는 다시 반영한다.
- **4지선다 (웹 `QuizView`, 모바일 `Quiz.tsx`):** 문제에 답하는 순간 `choice` 이벤트를 반영한다.
- **리스트 고르기 (웹 `ListQuizView`, 모바일 `ListQuiz.tsx`):** 제출하는 순간 `list` 이벤트를 반영한다.
- **퀴즈 공통:** 한 퀴즈 세션에서 카드마다 첫 답만 반영한다. "틀린 문제 다시 풀기" 라운드는 방금 정답을 본 직후라 반영하지 않는다.
- **저장 실패:** 점수 저장이 실패하면 지금 `setCardLearned` 실패를 다루는 방식과 같이 처리한다. 웹은 진행하지 않고, 모바일은 오류를 보여준다.

스토어 API는 `setCardLearned`(웹)와 `setLearned`(모바일)를 `recordFamiliarity(cardId, event)`로 바꾼다. 스토어 안에서 현재 점수를 읽어 `applyFamiliarity`를 적용하고, `familiarityAt = Date.now()`를 넣는다.

## 화면 변경 (`learned`를 대신하는 것)

| 위치 | 바뀌는 내용 |
|---|---|
| 대시보드 (웹·모바일) | 전체 친숙도 = 모든 카드 평균 점수(예: "친숙도 58점" + 막대). 세트별 진행 막대도 평균 점수. 지금 "남은 카드" 수를 쓰는 곳은 익숙함이 아닌 카드 수로 바꾼다. |
| 세트 카드 / 세트 타일 (웹 `SetCard`, 모바일 `SetSummary`·`SetTile`·`kit.Progress`) | "N장 기억" 대신 "친숙도 N점"과 평균 막대 |
| 세트 목록·폴더 상세의 "학습 중 / 완료" 필터 (웹 `AllSetsView`, `FolderDetailView`; 모바일 `SetLibrary`) | 평균으로 나눈 "낯섦 / 익숙해지는 중 / 익숙함" 필터 |
| 세트 상세 (웹 `SetDetailView`, 모바일 `SetDetail`) | 진행 표시는 평균 점수. 카드 필터는 "전체 / 낯섦 / 익숙해지는 중 / 익숙함"으로, 미평가는 낯섦에 포함한다. "모르는 카드만 학습"은 "익숙하지 않은 카드만 학습"(익숙함 단계가 아닌 카드). |
| 카드 목록의 "기억한 카드로 표시" 체크박스 (웹 `SetCardPreviewItem`, 모바일 `SetDetail`) | 삭제하고 그 자리에 단계 배지와 점수를 둔다 |
| 학습 카드의 "알아요" 배지 (웹 `Flashcard`, 모바일 `StudyCard`) | 단계 배지. 익숙함만 초록 테두리. |
| 학습 진행 표시와 완료 화면 (웹 `StudyView`·`StudyProgressBar`·`StudyComplete`, 모바일 `Study`) | "기억 N장"은 이번 라운드에서 "알아요"를 누른 카드 수. 완료 화면은 이번 라운드의 알아요/다시 볼게요 수와 세트 평균 점수. "알아요 제외하고 다시 학습"은 "익숙하지 않은 카드만 다시 학습". |
| 계정 (웹 `AccountView`, 모바일 `Account`) | "기억한 카드"는 익숙함 카드 수, 진행률은 평균 점수 |
| 학습 세션 시작 (웹 `initSession`, 모바일 `core/study.ts startSession`) | `unlearnedOnly`는 "익숙함 단계가 아닌 카드만" |

웹의 `ViewMode`에서 `onlyDifficult` 같은 이름은 의미를 맞춰 바꾸거나 유지한다(구현자 판단).

## 동기화와 Firestore

- **동기화 경로 이름:** "learned만 보내기"를 "progress만 보내기"로 바꾼다.
  - 웹: `pendingSync.learnedOnlyCardIds` → `progressOnlyCardIds`, `cardChange: 'learned'` → `'progress'`
  - 모바일: outbox의 `learnedOnly` → `progressOnly`
  - 공용 함수: `shouldPromoteCardToLearnedOnly` / `decideMissingCardSync`의 learned 이름도 함께 바꾼다.
  - 로컬에 남아 있던 옛 대기열 키(`learnedOnlyCardIds`, `learnedOnly`)는 읽을 때 새 키로 옮긴다.
- **보내는 내용:** progress만 보낼 때는 `{ familiarity, familiarityAt, learned: deleteField() }`를 쓴다. 점수가 없으면(초기화) 두 필드도 `deleteField()`로 지운다. 전체 카드를 쓸 때는 `learned` 대신 두 필드를 넣는다.
- **Firestore 규칙 (`firestore.rules`):** 내용 버전 없이 허용하는 변경을 넓힌다.

```
affectedKeys().hasOnly(['learned', 'familiarity', 'familiarityAt'])
&& (!('familiarity' in data) || (familiarity is int && 0 <= familiarity && familiarity <= 100))
&& (!('familiarityAt' in data) || familiarityAt is int)
&& (!('learned' in data) || learned is bool)
```

  `learned`를 계속 허용하는 이유는 구버전 모바일 앱의 알아요 저장이 거부되어 동기화가 멈추지 않게 하기 위해서다. 새 앱은 그 값을 이전용으로만 읽는다.
- **배포:** 규칙 배포(`firebase deploy --only firestore:rules`)는 사용자가 한다. 새 클라이언트를 배포하기 전에 먼저 해야 한다.
- **테스트:** 에뮬레이터 테스트(`tests/firestore-card-sync.test.cjs`, `tests/learned-sync-fixture.cjs`)를 새 필드로 고치고, 규칙이 범위 밖 점수와 다른 필드 변경을 거부하는지 확인한다.

## 기타

- 데이터 내보내기(`learningDataExport`)는 카드를 그대로 내보내므로 새 필드가 자동으로 들어간다.
- 모바일 목업 데이터(`mockData.ts`)의 `learned` 대신 다양한 점수를 넣는다.
- 기존 테스트 중 `learned`를 쓰는 것(웹 `folderStudy`·`keyboard`·`store`·`learnedSync`·`performance`, 모바일 `folder-study`·`store`·`cloud`·`study`)은 새 동작에 맞게 고친다.

## 구현자에게 맡기는 것

- 배지와 점수 표시의 정확한 모양. 기존 디자인 토큰을 쓰고, 단계 색은 낯섦 = warm, 익숙해지는 중 = 중립, 익숙함 = success.
- 파일·함수 이름의 세부 정리
- 작업 순서. 공용 로직 → 저장·동기화 → 이벤트 연결 → 화면 순서를 권한다.

## 내가 정한 것 (사용자 확인 필요)

- 단계 경계 40 / 75, 그리고 이벤트별 가중치 표의 숫자
- 기존 `learned: true`를 75점으로 이전
- 학습은 라운드마다, 퀴즈는 세션마다 카드별 첫 답만 반영하고, 틀린 문제 다시 풀기는 반영하지 않음
- 평균 점수에서 미평가 카드는 0점
- 세트 상세 카드 필터에서 미평가는 낯섦에 포함
- 구버전 앱 호환을 위해 규칙에서 `learned` 변경을 계속 허용
