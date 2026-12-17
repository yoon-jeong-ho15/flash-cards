# 카드 친숙도 점수 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 카드의 `learned`를 0–100 친숙도 점수로 바꾼다. 점수는 퀴즈(4지선다, 리스트 고르기)에서만 오르내리고, 웹·모바일·Firestore에 저장·동기화한다.

**Architecture:**
- 점수 계산, 단계, 평균, 옛 데이터 이전, 리스트 항목 인식은 모두 `packages/types/src/index.ts`의 순수 함수다. 두 앱이 함께 쓴다.
- 저장과 동기화는 지금의 "learned만 보내기" 경로를 그대로 쓰되, 보내는 필드를 `familiarity`/`familiarityAt`로 바꾼다.
- 학습하기는 점수와 무관해진다. "다시 볼게요" 표시는 세션 안에서만 쓰고 저장하지 않는다.

**Tech Stack:** TypeScript, React(웹, Zustand), React Native(모바일), Firebase Firestore, `node --test` (Node 24, `.ts`를 직접 require)

**Spec:** `docs/superpowers/specs/2026-12-17-card-familiarity-design.md`

## Global Constraints

- 점수: 0–100 정수. 미평가는 `undefined`이고 0과 다르다.
- 단계: `FAMILIARITY_LEARNING = 40`, `FAMILIARITY_FAMILIAR = 75`
  - 미평가 `unrated`, 0–39 `unfamiliar`, 40–74 `learning`, 75–100 `familiar`
- 리스트 고르기: 맞힘 r=0.35, 상한 100 / 틀림 r=0.20×(1 − hits/total)
- 4지선다: 맞힘 r=0.20, 상한 80(리스트 항목이 없는 카드는 100) / 틀림 r=0.40
- 공식
  - 맞힘: `s + r×(상한 − s)`. 이미 상한 이상이면 그대로.
  - 틀림: `s − r×s`
  - 미평가는 0으로 보고 계산한다.
  - 정수로 반올림(`Math.round`)한다. 맞힘이면 최소 +1(상한을 넘지 않음), 틀림이면 최소 −1(0 아래로 안 내려감).
- 옛 `learned: true`에 점수가 없으면 75점으로 본다.
- 평균 점수에서 미평가 카드는 0점이다. 카드가 없으면 0이다.
- 학습하기는 점수를 바꾸지 않는다. "알아요" 버튼, 배지, Enter 단축키는 없앤다.
- 퀴즈는 1회차(`round === 1`)의 답만 점수에 반영한다. "틀린 문제 다시 풀기" 회차는 반영하지 않는다.
- 화면 문구
  - 단계 이름: "새 카드"(미평가) / "낯섦" / "익숙해지는 중" / "익숙함"
  - 진행: "친숙도 N점"
  - 학습: "다시 볼 카드 N장", "다시 볼 카드만 다시 학습"
- 로컬에 저장된 대기열 키 이름 `learnedOnlyCardIds`(웹)와 `learnedOnly`(모바일)는 **바꾸지 않는다**. 사용자 기기에 남아 있는 대기열을 옮기다 잃지 않게 하려는 것이다. 의미만 "progress만 보내기"로 바뀌고, 선언부에 주석으로 남긴다. 공용 함수 `shouldPromoteCardToLearnedOnly`와 `decideMissingCardSync`의 이름도 그대로 둔다.

## Review Focus

1. **세트에 카드가 없을 때:** 평균은 0이어야 하고 `NaN%`나 0으로 나누기가 나오면 안 된다. 테스트는 Task 1(`averageFamiliarity([])`)과 Task 8의 세트 카드 렌더 확인.
2. **편집기에서 카드 내용을 고쳐 저장했을 때:** 점수와 `familiarityAt`이 그대로 남아야 한다. 테스트는 Task 4(웹 `saveSet`)와 Task 5(모바일 `saveSet`).
3. **Firestore 문서에 `familiarity: null`이 있거나(이전 null 쓰기) `learned: true`만 있을 때:** 각각 미평가와 75점으로 읽혀야 한다. 테스트는 Task 1(`familiarityFromLegacy`), Task 4·5(readCard).
4. **오프라인에서 점수를 기록한 뒤 같은 카드 내용을 고쳤을 때:** 한 번의 전체 쓰기에 점수와 내용이 함께 가야 한다. 반대로 점수만 바뀐 카드는 내용 버전을 올리지 않는 progress 쓰기로 가야 한다. 테스트는 Task 4·5(공유 fixture).
5. **퀴즈 중 다른 기기에서 카드가 삭제됐을 때:** 그 카드에 점수를 기록해도 오류 없이 아무 일도 일어나지 않아야 한다. 테스트는 Task 4·5(`recordFamiliarity` 없는 id).

---

### Task 1: 공용 점수 로직

**Files:**
- Modify: `packages/types/src/index.ts`
- Test: `apps/web/tests/familiarity.test.cjs` (새 파일, `listQuiz.test.cjs`처럼 `packages/types/src/index.ts`를 직접 require)

**Interfaces:**
- Produces:
  - `Card`에 `familiarity?: number; familiarityAt?: number;`를 추가한다. 이 Task에서는 `learned`를 `learned?: boolean` + `/** @deprecated legacy, read only for migration */`로 바꾸기만 하고, 제거는 Task 10에서 한다. 선택 필드로 바꿔도 컴파일이 깨지면 `learned: boolean`을 유지하고 deprecated 주석만 단다.
  - 상수: `FAMILIARITY_LEARNING = 40`, `FAMILIARITY_FAMILIAR = 75`, `CHOICE_QUIZ_CEILING = 80`, `LEGACY_LEARNED_FAMILIARITY = 75`
  - `type FamiliarityEvent = { kind: 'choice'; correct: boolean } | { kind: 'list'; hits: number; total: number }`
  - `type FamiliarityLevel = 'unrated' | 'unfamiliar' | 'learning' | 'familiar'`
  - `applyFamiliarity(score: number | undefined, event: FamiliarityEvent, hasListItems: boolean): number`
  - `familiarityLevel(score: number | undefined): FamiliarityLevel`
  - `averageFamiliarity(cards: Pick<Card, 'familiarity'>[]): number`: 정수로 반올림, 빈 배열이면 0
  - `familiarityFromLegacy(data: { familiarity?: unknown; familiarityAt?: unknown; learned?: unknown }): Pick<Card, 'familiarity' | 'familiarityAt'>`
    - 0–100 정수인 `familiarity`와 유한한 정수 `familiarityAt`은 그대로 둔다.
    - 둘 다 없고 `learned === true`면 `{ familiarity: 75 }`
    - 나머지는 `{}`
  - `listQuizEvent(question: ListQuizQuestion, picked: number[]): FamiliarityEvent`: `{ kind: 'list', hits: 고른 것 중 맞은 수, total: listAnswerCount(question) }`
  - `PROGRESS_FIELDS = ['familiarity', 'familiarityAt', 'learned'] as const`: 내용 비교에서 빼는 필드
  - `sameProgress(a: Card, b: Card): boolean`: `familiarity`와 `familiarityAt`이 모두 같은지

- [ ] **Step 1: 실패하는 테스트 작성**

```js
test('choice quiz: +20% toward 80, never past 80 when the card lists items', () => {
  assert.equal(applyFamiliarity(undefined, { kind: 'choice', correct: true }, true), 16);
  assert.equal(applyFamiliarity(70, { kind: 'choice', correct: true }, true), 72);
  assert.equal(applyFamiliarity(79, { kind: 'choice', correct: true }, true), 80); // min +1, capped
  assert.equal(applyFamiliarity(80, { kind: 'choice', correct: true }, true), 80);
  assert.equal(applyFamiliarity(85, { kind: 'choice', correct: true }, true), 85); // above cap: unchanged, not lowered
  let s; for (let i = 0; i < 200; i++) s = applyFamiliarity(s, { kind: 'choice', correct: true }, true);
  assert.equal(s, 80);
});
test('choice quiz reaches 100 on cards without list items', () => {
  assert.equal(applyFamiliarity(99, { kind: 'choice', correct: true }, false), 100);
  let s; for (let i = 0; i < 200; i++) s = applyFamiliarity(s, { kind: 'choice', correct: true }, false);
  assert.equal(s, 100);
});
test('list quiz: +35% toward 100; partial misses cost less', () => {
  assert.equal(applyFamiliarity(80, { kind: 'list', hits: 4, total: 4 }, true), 87);
  assert.equal(applyFamiliarity(99, { kind: 'list', hits: 2, total: 2 }, true), 100);
  assert.equal(applyFamiliarity(50, { kind: 'list', hits: 0, total: 4 }, true), 40);
  assert.equal(applyFamiliarity(50, { kind: 'list', hits: 3, total: 4 }, true), 48);
});
test('wrong answers: -40% on choice, at least -1, floor 0; unrated becomes 0', () => {
  assert.equal(applyFamiliarity(50, { kind: 'choice', correct: false }, true), 30);
  assert.equal(applyFamiliarity(1, { kind: 'choice', correct: false }, true), 0);
  assert.equal(applyFamiliarity(undefined, { kind: 'choice', correct: false }, true), 0);
});
test('levels, average and legacy migration', () => {
  assert.deepEqual([undefined, 0, 39, 40, 74, 75, 100].map(familiarityLevel),
    ['unrated', 'unfamiliar', 'unfamiliar', 'learning', 'learning', 'familiar', 'familiar']);
  assert.equal(averageFamiliarity([]), 0);
  assert.equal(averageFamiliarity([{}, { familiarity: 50 }]), 25);
  assert.deepEqual(familiarityFromLegacy({ learned: true }), { familiarity: 75 });
  assert.deepEqual(familiarityFromLegacy({ learned: false }), {});
  assert.deepEqual(familiarityFromLegacy({ familiarity: null, learned: false }), {});
  assert.deepEqual(familiarityFromLegacy({ familiarity: 30, familiarityAt: 5, learned: true }), { familiarity: 30, familiarityAt: 5 });
  assert.deepEqual(familiarityFromLegacy({ familiarity: 130 }), {});
});
test('listQuizEvent counts correct picks against the answer count', () => {
  const q = { cardId: 'c', choices: [{ text: 'a', correct: true }, { text: 'b', correct: true }, { text: 'x', correct: false }] };
  assert.deepEqual(listQuizEvent(q, [0, 2]), { kind: 'list', hits: 1, total: 2 });
});
```

- [ ] **Step 2: 실패 확인.** 실행 `cd apps/web && node --test tests/familiarity.test.cjs` → 예상: FAIL (`applyFamiliarity is not a function`)
- [ ] **Step 3: 위 Interfaces를 `packages/types/src/index.ts`에 구현한다.** 공식과 상수는 Global Constraints 그대로 쓴다.
- [ ] **Step 4: 통과 확인.** 실행 `cd apps/web && node --test tests/familiarity.test.cjs && pnpm --filter @flashcards/types typecheck` → PASS
- [ ] **Step 5: 커밋.** `feat: add card familiarity scoring logic`

### Task 2: 리스트 항목 인식 넓히기

**Files:**
- Modify: `packages/types/src/index.ts` (`listItems`)
- Test: `apps/web/tests/listQuiz.test.cjs`

**Interfaces:**
- Produces: `listItems(lines: string[]): string[]`. 시그니처는 그대로다. 규칙은 스펙 "리스트 항목 인식"을 따른다.
  - 표시된 줄은 `LIST_MARKER`이거나 `^\d+[.)]\s+`로 시작하는 줄이다.
  - 표시된 줄이 하나라도 있으면 표시된 줄만 항목이다.
  - 표시된 줄이 하나도 없으면 모든 줄이 항목이다.
  - 중복과 구분선 처리는 지금과 같다.

- [ ] **Step 1: 실패하는 테스트 추가** (기존 'only dash or bullet lines…' 테스트는 그대로 통과해야 한다)

```js
test('numbered lines are items like dashes', () => {
  assert.deepEqual(listItems(['특징', '1. 경합성', '2) 배제성', '3.14는 원주율']), ['경합성', '배제성']);
});
test('a back without marked lines lists each line', () => {
  assert.deepEqual(listItems(['경합성 있음', '배제성 있음', '경합성 있음.']), ['경합성 있음', '배제성 있음']);
  assert.deepEqual(listItems(['가장 가까운 역이 어디인가요?']), ['가장 가까운 역이 어디인가요?']);
  assert.deepEqual(listItems(['---']), []);
  assert.deepEqual(listItems([]), []);
});
test('one-line backs make a list quiz possible', () => {
  const cards = ['a', 'b', 'c'].map((id) => ({ id, front: `${id}\u0000`, items: listItems([`뜻 ${id}`]) }));
  assert.equal(canBuildListQuiz(cards, (c) => c.items), true);
});
```

- [ ] **Step 2: 실패 확인.** 실행 `cd apps/web && node --test tests/listQuiz.test.cjs` → FAIL
- [ ] **Step 3: `listItems`를 구현한다.** 기존 테스트가 기대하는 머리말 줄 제외 동작은 유지한다.
- [ ] **Step 4: 통과 확인.** 같은 명령 → PASS. 기존 `buildListQuiz` 테스트도 모두 통과해야 한다.
- [ ] **Step 5: 커밋.** `feat: read numbered and plain lines as list quiz items`

### Task 3: Firestore 규칙

**Files:**
- Modify: `firestore.rules`
- Test: `tests/firestore-card-sync.test.cjs`

**Interfaces:** 내용 버전 없는 업데이트 분기를 스펙의 규칙식으로 바꾼다.
- `affectedKeys().hasOnly(['learned','familiarity','familiarityAt'])`
- `familiarity`: 있으면 `is int`이고 0–100
- `familiarityAt`: 있으면 `is int`
- `learned`: 있으면 `is bool`
- `'x' in request.resource.data` 형태로 쓴다.

- [ ] **Step 1: 실패하는 에뮬레이터 테스트 추가.** 기존 문서에 대해 다음을 확인한다.
  - 허용: `updateDoc(ref, { familiarity: 42, familiarityAt: 1, learned: deleteField() })`
  - 허용: `{ familiarity: deleteField(), familiarityAt: deleteField() }`
  - 허용: 구버전 클라이언트의 `{ learned: true }`
  - 거부: `{ familiarity: 101 }`, `{ familiarity: 4.5 }`, `{ familiarity: 42, termRichText: 'x' }`
- [ ] **Step 2: 실패 확인.** 실행 `pnpm test:firestore` → 새 허용 케이스가 FAIL (permission-denied)
- [ ] **Step 3: 규칙 수정**
- [ ] **Step 4: 통과 확인.** 같은 명령 → PASS
- [ ] **Step 5: 커밋.** `feat: allow familiarity progress writes in Firestore rules`. 배포는 사용자가 한다.

### Task 4: 웹 데이터 계층 (읽기·저장·동기화)

**Files:**
- Modify:
  - `apps/web/src/services/flashcardService.ts` (`readCard`, progress 쓰기, 전체 쓰기)
  - `apps/web/src/store/accountStorage.ts` (읽을 때 카드 정규화)
  - `apps/web/src/store/syncQueue.ts` (`enqueueChanges`)
  - `apps/web/src/store/slices/cardSlice.ts`, `apps/web/src/store/types.ts`
  - `apps/web/src/hooks/useSetEditor.ts` (점수 유지)
- Test:
  - `tests/learned-sync-fixture.cjs`(공유)
  - `apps/web/tests/learnedSync.test.cjs`, `store.test.cjs`, `transport.test.cjs`, `support.cjs`

**Interfaces:**
- Consumes (Task 1): `familiarityFromLegacy`, `applyFamiliarity`, `PROGRESS_FIELDS`, `sameProgress`, `FamiliarityEvent`
- Produces:
  - 스토어: `setCardLearned` 대신 `recordFamiliarity(id: string, event: FamiliarityEvent, hasListItems: boolean): Promise<void>`
    - 현재 점수에 `applyFamiliarity`를 적용하고 `familiarityAt: Date.now()`를 넣는다.
    - 없는 id면 아무것도 바꾸지 않고 resolve한다.
  - `resetSetProgress(setId)`: 세트 카드의 `familiarity`와 `familiarityAt`을 제거한다.
  - `applyChanges`/`enqueueChanges`의 `cardChange?: 'learned'`는 `'progress'`로 이름을 바꾼다. `updateCard`가 progress 필드만 바꾸는 경우의 판정도 함께 바꾼다.
  - `enqueueChanges`: `key === 'learned'` 대신 `PROGRESS_FIELDS.includes(key)`, `oldCard.learned === card.learned` 대신 `sameProgress(oldCard, card)`
  - progress 쓰기: `updateDoc(ref, { familiarity: card.familiarity ?? deleteField(), familiarityAt: card.familiarityAt ?? deleteField(), learned: deleteField() })`
  - 전체 쓰기(merge set): 카드 data에서 `learned`는 항상 `deleteField()`, `familiarity`/`familiarityAt`이 없으면 `deleteField()`
  - `readCard`와 `readAccount`: 카드에 `...familiarityFromLegacy(data)`를 펼치고 `learned`는 버린다.
  - `useSetEditor`: 기존 카드는 `learned` 대신 `familiarity`와 `familiarityAt`을 그대로 넘긴다.

- [ ] **Step 1: 공유 fixture와 웹 테스트를 새 API로 바꾼다.**
  - 어댑터의 `rate(id, correct)`는 `recordFamiliarity(id, { kind: 'choice', correct }, true)`로 바꾼다.
  - 서버 문서의 `learned === true` 검사는 `familiarity === 16`(미평가에서 4지선다 한 번 맞힘: 0.2×80)과 `learned` 필드 부재로 바꾼다.
  - fixture의 가짜 firestore에 `deleteField()` sentinel을 넣고, update와 merge set이 그 키를 지우게 한다.
  - 새 테스트:
    - `'readCard maps learned:true to 75 and null familiarity to unrated'`
    - `'saveSet keeps a card's familiarity when its text changes'`
    - `'recordFamiliarity on a deleted card is a no-op'`
    - `'a progress change then a text edit offline sends one full write carrying both'`
    - `'a stored snapshot with learned:true loads as familiarity 75'`
- [ ] **Step 2: 실패 확인.** 실행 `cd apps/web && node --test tests/*.test.cjs` → 바꾼 테스트가 FAIL
- [ ] **Step 3: Interfaces대로 구현한다.** `learnedOnlyCardIds` 선언부에 "progress(familiarity)만 보내는 카드. 기존 저장 키라 이름을 유지한다"는 주석을 단다.
- [ ] **Step 4: 통과 확인.** 같은 명령 → PASS
- [ ] **Step 5: 커밋.** `feat(web): store and sync card familiarity instead of learned`

### Task 5: 모바일 데이터 계층

**Files:**
- Modify:
  - `apps/mobile/src/core/store.ts` (`mutate`, `saveSet`, `updateCard`, `setLearned`, `resetProgress`, 스냅샷 로드)
  - `apps/mobile/src/core/types.ts` (`CardInput`, Operation 주석)
  - `apps/mobile/src/platform/cloud.ts` (`readCard`, progress 쓰기, 전체 쓰기)
- Test: `apps/mobile/tests/store.test.cjs`, `cloud.test.cjs`, `helpers.cjs`, 공유 `tests/learned-sync-fixture.cjs`(Task 4에서 바뀜)

**Interfaces:**
- Consumes: Task 1과 같다.
- Produces:
  - `store.recordFamiliarity(id: string, event: FamiliarityEvent, hasListItems: boolean): Promise<void>`가 `setLearned`를 대신한다.
  - `store.resetProgress(setId)`는 두 필드를 제거한다.
  - `mutate`의 `cardChange`는 `'progress'`다.
  - 스냅샷 로드(`parse` 함수, store.ts:25 근처)에서 카드와 `cardConflicts`에 `familiarityFromLegacy`를 적용한다.
  - `cloud.push`의 progress 쓰기와 전체 쓰기는 Task 4와 같은 payload를 쓴다.
  - `CardInput`의 `learned`는 `familiarity?`/`familiarityAt?`로 바꾼다.

- [ ] **Step 1: 테스트를 새 API로 바꾼다.**
  - `store.test.cjs`의 learned 단언은 점수 단언으로 바꾼다. 예: "saving card order preserves current familiarity"
  - deck-to-set 이전 테스트는 `learned: true` → `familiarity: 75`를 단언한다.
  - `cloud.test.cjs`는 공유 fixture 어댑터를 Task 4처럼 바꾼다.
  - Review Focus 2·3·5에 해당하는 테스트를 추가한다.
- [ ] **Step 2: 실패 확인.** 실행 `pnpm --filter @flashcards/mobile test` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인.** 같은 명령 → PASS
- [ ] **Step 5: 커밋.** `feat(mobile): store and sync card familiarity instead of learned`

### Task 6: 퀴즈에서 점수 기록 (웹·모바일)

**Files:**
- Modify:
  - `apps/web/src/components/study/QuizView.tsx`, `ListQuizView.tsx`
  - `apps/mobile/src/ui/Quiz.tsx`, `ListQuiz.tsx`

**Interfaces:**
- Consumes:
  - Task 4·5의 `recordFamiliarity`
  - Task 1의 `listQuizEvent`
  - `cardListItems(card).length > 0`: 웹 `utils/search`, 모바일 `core/content`
- 동작
  - 4지선다: `choose`에서 `round === 1`일 때만 `recordFamiliarity(question.cardId, { kind: 'choice', correct: choiceId === question.cardId }, hasListItems)`
  - 리스트 고르기: `submit`에서 `round === 1`일 때만 `recordFamiliarity(question.cardId, listQuizEvent(question, picked), true)`
  - 기록이 실패해도 퀴즈 진행은 막지 않는다. 웹은 `console.error`만 남기고, 모바일은 기존 `showError` 패턴을 따른다.

- [ ] **Step 1: 구현**
- [ ] **Step 2: 웹에서 확인.** `preview_start`로 웹을 띄운다.
  - 세트에서 4지선다 1문제를 맞히면 세트 상세의 카드 점수가 20이 된다.
  - 틀린 문제 다시 풀기에서 맞혀도 점수가 그대로다.
  - 리스트 고르기를 맞히면 점수가 오른다.
- [ ] **Step 3: 타입 검사.** 실행 `pnpm typecheck` → 오류 없음
- [ ] **Step 4: 커밋.** `feat: record familiarity from quiz answers`

### Task 7: 학습하기에서 "알아요" 제거 (웹)

**Files:**
- Modify:
  - `apps/web/src/hooks/useStudySession.ts`, `useStudyShortcuts.ts`
  - `apps/web/src/components/study/StudyView.tsx`, `Flashcard.tsx`, `StudyProgressBar.tsx`, `StudyComplete.tsx`
- Test: `apps/web/tests/keyboard.test.cjs`, `folderStudy.test.cjs`

**Interfaces:**
- Produces (`StudySessionState`)
  - 없애는 것: `handleToggleKnow`, `isCurrentCardLearned`, `masteredCount`, `remainingUnlearnedCount`, `handleRestartUnlearned`, `handleRate`
  - 추가하는 것
    - `againCount: number`
    - `handleAgain(): void`: 현재 카드를 이번 라운드의 다시 볼 카드로 표시하고 다음으로 넘긴다. 저장하지 않는다.
    - `handleRestartAgain(): void`: 다시 볼 카드만으로 다음 라운드
  - 세션 시작
    - 세트 학습에서 `onlyDifficult`가 참이면 `familiarityLevel(card.familiarity) !== 'familiar'`인 카드만 고른다. 그런 카드가 없으면 전체다.
    - 그 밖에는 전체다. 폴더 학습은 지금처럼 전체를 섞는다.
  - `useStudyShortcuts`: `onToggleKnow`와 Enter 처리를 없앤다.
  - `StudyComplete`: `difficultCardsCount` 대신 `againCount`와 `averageScore`를 받는다. "다시 볼 카드만 다시 학습"은 `againCount === 0`이면 비활성이다.

- [ ] **Step 1: 테스트 수정과 추가**
  - `'Enter no longer marks a card'`: Enter를 눌러도 카드 상태와 인덱스가 그대로다.
  - `'again marks are session-only and restart only those cards'`: 두 카드에 `handleAgain` → `handleRestartAgain` → 세션 카드가 그 두 장이다. 스토어 카드는 바뀌지 않는다.
  - `folderStudy`의 learned 기반 단언을 바꾼다.
- [ ] **Step 2: 실패 확인.** 실행 `cd apps/web && node --test tests/keyboard.test.cjs tests/folderStudy.test.cjs` → FAIL
- [ ] **Step 3: 구현.** 하단 버튼은 "다시 볼게요" 하나다. 카드의 "알아요" 배지와 초록 테두리를 없앤다. 진행 표시는 "다시 볼 카드 N장"이다.
- [ ] **Step 4: 통과 확인.** 같은 명령 → PASS. 브라우저에서 학습 화면을 스크린샷으로 확인한다.
- [ ] **Step 5: 커밋.** `feat(web): remove know button from study; again marks are session-only`

### Task 8: 학습하기에서 "알아요" 제거 (모바일)

**Files:**
- Modify: `apps/mobile/src/core/study.ts`, `apps/mobile/src/ui/Study.tsx`, `StudyCard.tsx`, `apps/mobile/src/app/App.tsx`
- Test: `apps/mobile/tests/study.test.cjs`, `folder-study.test.cjs`

**Interfaces:**
- Produces
  - `StudySession`에 `again: string[]`을 추가한다.
  - `startSession(cards: Card[], shuffle = false, unfamiliarOnly = false, round = 1, onlyIds?: string[]): StudySession`
    - `unfamiliarOnly`면 익숙함이 아닌 카드만 고른다. 없으면 전체다.
    - `onlyIds`가 있으면 그 카드만 고른다.
  - `markAgain(session: StudySession, id: string): StudySession`: 중복 없이 추가하고 다음 카드로 간다(`stepSession` 규칙).
  - `Study.tsx`의 prop `unlearnedOnly`는 `unfamiliarOnly`로 바꾼다. 하단 버튼은 "다시 볼게요"만 남는다. 완료 화면은 Task 7과 같은 문구다.

- [ ] **Step 1: 테스트 작성**
  - `'markAgain records the card once and advances'`
  - `'startSession with onlyIds restarts just the again cards'`
  - `'unfamiliarOnly keeps cards below 75 and unrated ones'`
- [ ] **Step 2: 실패 확인.** 실행 `pnpm --filter @flashcards/mobile test` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인.** 같은 명령 → PASS
- [ ] **Step 5: 커밋.** `feat(mobile): remove know button from study; again marks are session-only`

### Task 9: 점수 표시 (웹·모바일 화면)

**Files:**
- Create: `apps/web/src/components/common/FamiliarityBadge.tsx`
- Modify (웹):
  - `DashboardView`, `SetCard`, `AllSetsView`, `FolderDetailView`, `AllFoldersView`
  - `SetDetailView`, `SetCardPreviewItem`, `AccountView`
  - `lib/learning.ts`(샘플 그대로)
- Modify (모바일):
  - `ui/kit.tsx`(`Progress`), `CollectionSurface.tsx`(`SetSummary`), `SetTile`, `SetLibrary`
  - `SetDetail`, `Dashboard`, `Account`, `StudySetup`
  - `platform/mockData.ts`

**Interfaces:**
- Consumes: `averageFamiliarity`, `familiarityLevel`
- Produces
  - 웹 `FamiliarityBadge({ score }: { score: number | undefined })`: 단계 이름과 점수를 보여준다. 미평가는 "새 카드"다. 색은 낯섦 warm, 익숙해지는 중 중립, 익숙함 success, 기존 토큰을 쓴다.
  - 모바일에서는 같은 모양을 `kit.tsx`의 작은 컴포넌트로 만든다.
  - `SetCard`/`SetSummary`/`Progress`의 prop `learnedCount`/`learned`는 `averageScore: number`로 바꾼다. 표시 문구는 "친숙도 N점"이고 막대 폭은 N%다.
  - 세트 필터 `'in-progress' | 'completed'`(웹)와 `'unlearned' | 'completed'`(모바일)는 `'unfamiliar' | 'learning' | 'familiar'`로 바꾼다. `familiarityLevel(averageFamiliarity(cards))`로 판정하고, 카드가 없는 세트는 어느 단계 필터에도 들지 않는다.
  - 세트 상세 카드 필터: 전체 / 낯섦(미평가 포함) / 익숙해지는 중 / 익숙함
  - "모르는 카드만 학습"은 "익숙하지 않은 카드만 학습"이다. 익숙함이 아닌 카드 수를 쓴다.
  - 카드 목록의 체크박스 대신 `FamiliarityBadge`를 둔다.
  - 계정: "익숙한 카드" 수와 평균 점수
  - 대시보드
    - 전체 평균과 세트별 평균
    - "남은 카드"는 익숙함이 아닌 카드 수
  - 모바일 mockData: `learned` 대신 0–100 사이 다양한 `familiarity`

- [ ] **Step 1: 구현**
- [ ] **Step 2: 확인.** 실행 `pnpm typecheck` → 오류 없음. `preview_start`로 웹 확인:
  - 대시보드, 세트 목록 필터, 세트 상세 필터와 배지
  - 빈 세트의 세트 카드가 "친숙도 0점"이고 `NaN`이 없음(Review Focus 1)
  - 스크린샷
- [ ] **Step 3: 커밋.** `feat: show familiarity scores in place of learned progress`

### Task 10: `learned` 제거와 마무리

**Files:**
- Modify:
  - `packages/types/src/index.ts`: `Card.learned` 삭제. `familiarityFromLegacy`의 입력 타입만 `learned`를 안다.
  - 남은 참조 전부: `rg -n "\.learned|learned:" apps packages`

- [ ] **Step 1: 타입에서 제거하고 컴파일 오류를 모두 고친다.**
- [ ] **Step 2: 전체 확인.**
  - `pnpm typecheck`
  - `cd apps/web && pnpm test`
  - `pnpm --filter @flashcards/mobile test`
  - `pnpm test:firestore`
  - 전부 PASS해야 한다.
  - `rg -n "learned" apps/*/src packages`에는 대기열 키(`learnedOnly*`)와 이전 함수만 남아야 한다.
- [ ] **Step 3: 커밋.** `refactor: drop the learned field`

배포 순서(사용자 몫): `firebase deploy --only firestore:rules`를 먼저 하고, 그다음 웹과 모바일을 배포한다.
