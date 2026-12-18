# FSRS 복습 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 카드 친숙도 점수(0~100)를 FSRS 기억 상태(`memory`)로 바꾸고, 화면은 기억 확률 %로, 오늘 탭은 "오늘 복습할 카드"(4지선다 복습 · 리스트 고르기 복습)로 바꾼다.

**Architecture:** FSRS 계산·이전·표시 단계·오늘 고르기는 `packages/types/src/index.ts`의 순수 함수로 두고 웹·모바일이 같이 쓴다(`ts-fsrs`는 이 파일 안에서만 import). 카드 문서에 `memory` 맵 하나를 저장하고, 기존 진행 필드 동기화 경로(`PROGRESS_FIELDS`, 진행 전용 쓰기, `progressChanged` 표시)를 그대로 탄다. 옛 점수는 저장하지 않고 `effectiveMemory(card)`가 읽을 때마다 시작 상태로 바꾼다.

**Tech Stack:** TypeScript, `ts-fsrs`, React + Vite + Zustand(웹), React Native/Expo(모바일), Firestore 규칙, `node --test` (.cjs)

**Spec:** `docs/superpowers/specs/2026-12-18-fsrs-review-design.md`

## Global Constraints

- `ts-fsrs` 6.x, FSRS-6 모델, 스케줄러는 동기로 한 번 생성(`DefaultScheduler()` 금지). 설정: 목표 기억 확률 0.9, fuzz 끔, 분 단위 학습 단계 끔, 최대 간격 36500일. v6에서 동기 FSRS-6 생성이 안 되거나 Metro/테스트가 하위 경로를 못 읽으면 `ts-fsrs@5.4.2`의 `fsrs()`로 바꾸고 커밋 메시지에 적는다. 저장 형식은 같다.
- `CardMemory = { stability: number(>0, 일), difficulty: number(1~10), due: ms 정수, lastReview: ms 정수, reps: 정수≥0, lapses: 정수≥0 }`. Firestore 필드 이름 `memory`, 키는 정확히 이 여섯 개.
- 평가: 4지선다 정답 `good`, 오답 `again`. 리스트 고르기 `hits >= total`(total>0) `good`, `hits/total >= 0.5` `hard`, 나머지(total 0 포함) `again`. `easy`는 안 씀.
- 이전: 옛 점수 ≥75 → 안정성 21일, 40~74 → 7일, <40 → 1일, 점수 없음 → memory 없음. 난이도 5, reps 1, lapses 0, `lastReview = familiarityAt ?? LEGACY_MEMORY_EPOCH`, `due = lastReview + 안정성×86400000`. `LEGACY_MEMORY_EPOCH = Date.UTC(2026, 11, 18)`. 이전 상태는 store에 넣지도 저장하지도 않는다.
- 기억 확률 단계: ≥0.90 `remembered`(초록, "잘 기억함"), ≥0.75 `fading`(노랑, "흐려지는 중"), 그 밑 `forgetting`(빨강, "잊어 가는 중"), memory 없음 `new`(회색, "새 카드"). 판정은 반올림 전 값, % 표시는 `Math.round(r*100)`.
- 배지 문구: `기억 확률 N%` / `새 카드`. 평균은 memory 있는 카드만, 새 카드는 "새 카드 N장"으로 따로.
- 한 화면을 그릴 때 `now`는 한 번 정해 모든 카드에 쓴다.
- 반영: 퀴즈 화면 방문마다 카드별 첫 답만(`claimFirstAnswer`). 학습하기는 반영 안 함.
- 오늘 묶음 종류 `'choice' | 'list'`, 이름 "4지선다 복습" / "리스트 고르기 복습". 후보: memory 있고 `due` < 기기 시간대 다음 날 0시. `stability >= 21` 이고 리스트 항목 있으면 `list`, 아니면 `choice`. 정렬 `due` 오름차순, 같으면 id. 장수 제한 없음. 웹 저장 키 `flashcards_today_v2:<user:uid | guest>`.
- `familiarity`, `familiarityAt`, `learned`는 새로 쓰지 않는다. 단 `memory`가 없는 카드의 진행 전용 쓰기(업데이트 전 대기열)는 지금처럼 옛 필드를 보낸다.
- `firebase deploy`는 실행하지 않는다(사용자가 직접). `pnpm test:firestore`는 Java가 없으면 실행 못 한다고 보고만 한다.
- 각 Task 끝: `cd apps/web && node --test tests/*.test.cjs`, `pnpm --filter @flashcards/mobile test`, `pnpm typecheck` 통과. 커밋은 경로 지정(`git commit -- <paths>`), 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **업데이트 직후 옛 점수만 있는 카드:** 새 카드가 아니라 기억 확률과 색이 보이고, 진행 변경으로 잡혀 서버에 올라가지 않는다. → Task 4 `a legacy-only card is not queued after load`, Task 5 같은 이름.
2. **다른 기기에서 갱신된 memory + 이 기기의 콘텐츠 편집:** 콘텐츠 쓰기가 원격 memory를 덮어쓰지 않는다. → Task 4 `content write keeps remote memory`, Task 5 같은 이름.
3. **업데이트 전 대기열의 옛 점수 쓰기:** 옛 필드로 그대로 올라가고 실패하지 않는다. → Task 4 `queued legacy progress still sends familiarity`, Task 5 같은 이름.
4. **자정 직전·직후의 due:** 오늘 23:59 due는 오늘 묶음, 내일 00:00 due는 아니다. → Task 3 `today picks cards due before tomorrow`.
5. **서버에서 받은 망가진 memory(키 누락, 음수):** 버리고 옛 점수나 새 카드로 본다. 앱이 죽지 않는다. → Task 1 `memoryFromStored drops invalid data`.

---

## File Structure

- `packages/types/src/index.ts` — 추가: FSRS(`CardMemory`, 평가, 갱신, 기억 확률, 이전, 읽기 검증), 표시 단계·집계, 새 오늘 고르기. 삭제(Task 8): 친숙도 점수 계산·단계·집계.
- `packages/types/package.json` — `ts-fsrs` 의존성.
- `firestore.rules`, `tests/firestore-card-sync.test.cjs` — `memory` 검증.
- 웹: `store/slices/cardSlice.ts`, `store/types.ts`, `store/accountStorage.ts`, `store/syncQueue.ts`, `services/flashcardService.ts`, `components/study/{QuizView,ListQuizView,StudyComplete,StudyView,TodaySession}.tsx`, `components/common/FamiliarityBadge.tsx`, `components/set/*`, `components/folder/*`, `components/dashboard/{DashboardView,TodayBundles}.tsx`, `components/account/AccountView.tsx`, `hooks/{useTodayPicks,useQuizSource,useStudySession}.ts`, `services/todayStorage.ts`, `routing.ts`, `App.tsx`.
- 모바일: `core/{store,types,content,study}.ts`, `platform/{cloud,mockData}.ts`, `ui/{Quiz,ListQuiz,Study,kit,CollectionSurface,Dashboard,Account,SetDetail,SetLibrary,SetTile,StudySetup,TodayBundles,TodaySession,useTodayPicks,useQuizSource,navigation}.tsx|ts`, `app/App.tsx`.
- 테스트: 웹 `tests/memory.test.cjs`(새), `familiarity.test.cjs`(Task 8에서 정리), `today.test.cjs`, `store.test.cjs`, `learnedSync.test.cjs`, `quiz.test.cjs`, `listQuiz.test.cjs`, `routing.test.cjs`. 모바일 `tests/store.test.cjs`, `cloud.test.cjs`, `study.test.cjs`, `folder-study.test.cjs`.

---

### Task 1: 공용 FSRS 계산과 이전

**Files:**
- Modify: `packages/types/src/index.ts`, `packages/types/package.json`, `pnpm-lock.yaml`
- Create: `apps/web/tests/memory.test.cjs`

**Interfaces:**
- Produces:
  - `interface CardMemory { stability; difficulty; due; lastReview; reps; lapses }`, `Card.memory?: CardMemory`
  - `type ReviewGrade = 'again' | 'hard' | 'good'`
  - `gradeOf(event: FamiliarityEvent): ReviewGrade`
  - `reviewMemory(memory: CardMemory | undefined, grade: ReviewGrade, now: number): CardMemory`
  - `recallProbability(memory: CardMemory | undefined, now: number): number | undefined` (0~1)
  - `LEGACY_MEMORY_EPOCH: number`
  - `memoryFromLegacy(card: Pick<Card, 'familiarity' | 'familiarityAt'>): CardMemory | undefined`
  - `effectiveMemory(card: Pick<Card, 'memory' | 'familiarity' | 'familiarityAt'>): CardMemory | undefined`
  - `memoryFromStored(value: unknown): CardMemory | undefined` (서버·로컬 저장소에서 읽은 값 검증)
  - `PROGRESS_FIELDS`에 `'memory'` 추가, `sameProgress`가 `memory`를 값으로 비교

- [ ] **Step 1: 실패하는 테스트** — `apps/web/tests/memory.test.cjs` (`familiarity.test.cjs`처럼 `packages/types/src/index.ts`를 require). `DAY = 86400000`, `T = Date.UTC(2027,0,10)`.

```js
test('grades follow the table', () => {
  assert.equal(gradeOf({ kind: 'choice', correct: true }), 'good');
  assert.equal(gradeOf({ kind: 'choice', correct: false }), 'again');
  assert.equal(gradeOf({ kind: 'list', hits: 3, total: 3 }), 'good');
  assert.equal(gradeOf({ kind: 'list', hits: 2, total: 4 }), 'hard');
  assert.equal(gradeOf({ kind: 'list', hits: 1, total: 4 }), 'again');
  assert.equal(gradeOf({ kind: 'list', hits: 0, total: 0 }), 'again');
});
test('a new card gets memory on its first answer', () => {
  const m = reviewMemory(undefined, 'good', T);
  assert.equal(m.reps, 1); assert.equal(m.lapses, 0); assert.equal(m.lastReview, T);
  assert.ok(m.stability > 0 && m.difficulty >= 1 && m.difficulty <= 10 && m.due > T);
  assert.ok(Number.isInteger(m.due));
});
test('good after the due date grows stability, the same day barely does', () => {
  const m = reviewMemory(undefined, 'good', T);
  const late = reviewMemory(m, 'good', m.due);
  const same = reviewMemory(m, 'good', T + 60000);
  assert.ok(late.stability > m.stability * 1.5);
  assert.ok(same.stability < late.stability);
});
test('again shrinks stability and counts a lapse', () => {
  const m = reviewMemory(reviewMemory(undefined, 'good', T), 'good', T + 5 * DAY);
  const a = reviewMemory(m, 'again', m.due);
  assert.ok(a.stability < m.stability); assert.equal(a.lapses, m.lapses + 1);
});
test('recall falls over time and is about 0.9 at due', () => {
  const m = reviewMemory(undefined, 'good', T);
  assert.equal(recallProbability(undefined, T), undefined);
  assert.ok(recallProbability(m, T) > 0.99);
  const atDue = recallProbability(m, m.due);
  assert.ok(atDue > 0.85 && atDue < 0.95);
  assert.ok(recallProbability(m, m.due + 30 * DAY) < atDue);
});
test('legacy scores seed memory by band', () => {
  const at = T - 2 * DAY;
  assert.equal(memoryFromLegacy({ familiarity: 80, familiarityAt: at }).stability, 21);
  assert.equal(memoryFromLegacy({ familiarity: 75, familiarityAt: at }).stability, 21);
  assert.equal(memoryFromLegacy({ familiarity: 74, familiarityAt: at }).stability, 7);
  assert.equal(memoryFromLegacy({ familiarity: 40, familiarityAt: at }).stability, 7);
  assert.equal(memoryFromLegacy({ familiarity: 39, familiarityAt: at }).stability, 1);
  assert.deepEqual(memoryFromLegacy({ familiarity: 0, familiarityAt: at }),
    { stability: 1, difficulty: 5, due: at + DAY, lastReview: at, reps: 1, lapses: 0 });
  assert.equal(memoryFromLegacy({}), undefined);
});
test('legacy cards without familiarityAt use the fixed epoch', () => {
  const a = memoryFromLegacy({ familiarity: 50 });
  assert.equal(a.lastReview, LEGACY_MEMORY_EPOCH);
  assert.deepEqual(memoryFromLegacy({ familiarity: 50 }), a);
});
test('effectiveMemory prefers stored memory', () => {
  const m = reviewMemory(undefined, 'good', T);
  assert.equal(effectiveMemory({ memory: m, familiarity: 10, familiarityAt: 1 }), m);
  assert.equal(effectiveMemory({ familiarity: 80, familiarityAt: T }).stability, 21);
});
test('memoryFromStored drops invalid data', () => {
  const m = reviewMemory(undefined, 'good', T);
  assert.deepEqual(memoryFromStored(m), m);
  assert.equal(memoryFromStored(undefined), undefined);
  assert.equal(memoryFromStored({ ...m, stability: 0 }), undefined);
  assert.equal(memoryFromStored({ ...m, difficulty: 11 }), undefined);
  assert.equal(memoryFromStored({ ...m, reps: -1 }), undefined);
  assert.equal(memoryFromStored({ ...m, due: 1.5 }), undefined);
  const { lapses, ...missing } = m; assert.equal(memoryFromStored(missing), undefined);
});
test('memory is a progress field', () => {
  const m = reviewMemory(undefined, 'good', T);
  assert.ok(PROGRESS_FIELDS.includes('memory'));
  assert.equal(sameProgress({ id: 'c', memory: m }, { id: 'c', memory: { ...m } }), true);
  assert.equal(sameProgress({ id: 'c', memory: m }, { id: 'c', memory: { ...m, reps: 2 } }), false);
});
```

- [ ] **Step 2: 실행해서 실패 확인** — `cd apps/web && node --test tests/memory.test.cjs` → `gradeOf is not a function`.
- [ ] **Step 3: 구현** — `pnpm --filter @flashcards/types add ts-fsrs@^6`. 위 Interfaces를 `index.ts`에 더한다. 라이브러리 카드는 `CardMemory`에서 상태 Review로 만들고, memory 없으면 라이브러리의 빈 새 카드. 결과 `due`는 `Math.round`로 ms 정수. 기억 확률은 라이브러리 망각 곡선에 경과 일수 `(now - lastReview) / DAY`(소수)를 넣는다(음수면 0).
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, 그리고 전체 웹·모바일 테스트와 `pnpm typecheck`(모바일 esbuild가 `ts-fsrs`를 번들하는지 여기서 확인).
- [ ] **Step 5: 커밋** — `feat: add FSRS card memory to shared types`

### Task 2: 공용 표시 단계와 집계

**Files:**
- Modify: `packages/types/src/index.ts`
- Test: `apps/web/tests/memory.test.cjs`

**Interfaces:**
- Consumes: Task 1 `effectiveMemory`, `recallProbability`
- Produces:
  - `type RecallLevel = 'new' | 'forgetting' | 'fading' | 'remembered'`, `RECALL_LEVEL_LABEL: Record<RecallLevel, string>` (`새 카드`/`잊어 가는 중`/`흐려지는 중`/`잘 기억함`)
  - `RECALL_REMEMBERED = 0.9`, `RECALL_FADING = 0.75`
  - `type MemoryCard = Pick<Card, 'memory' | 'familiarity' | 'familiarityAt'>`
  - `recallOf(card: MemoryCard, now: number): number | undefined` (= `recallProbability(effectiveMemory(card), now)`)
  - `recallPercent(card: MemoryCard, now: number): number | undefined` (반올림 정수)
  - `recallLevel(card: MemoryCard, now: number): RecallLevel`
  - `recallTone(level: RecallLevel): FamiliarityTone` (new→neutral, forgetting→red, fading→yellow, remembered→green)
  - `type RecallFilter = Exclude<RecallLevel, 'new'>`; `cardMatchesRecall(card, filter, now): boolean`; `setMatchesRecall(cards, filter, now): boolean` (빈 세트는 false)
  - `notRememberedCount(cards, now): number`; `canStudyNotRememberedOnly(cards, now): boolean` (초록 아닌 카드와 초록 카드가 둘 다 있을 때만)
  - `interface RecallTally { total: number; newCount: number; remembered: number; average: number | undefined }` (`average`는 0~100 반올림 전, memory 있는 카드만), `EMPTY_RECALL_TALLY`, `recallTally(cards, now): RecallTally`, `tallyRecallBySet(cards: (MemoryCard & Pick<Card,'setId'>)[], now): Map<string, RecallTally>`

- [ ] **Step 1: 실패하는 테스트** — 같은 파일에 추가.

```js
const fresh = (stabilityDays, ageDays) => ({ memory: { stability: stabilityDays, difficulty: 5, due: T, lastReview: T - ageDays * DAY, reps: 1, lapses: 0 } });
test('levels split at 90% and 75%', () => {
  assert.equal(recallLevel({}, T), 'new');
  assert.equal(recallLevel(fresh(10, 0), T), 'remembered');
  const r = (c) => recallOf(c, T);
  const fading = fresh(1, 3), forgetting = fresh(1, 30);
  assert.ok(r(fading) < 0.9 && r(fading) >= 0.75); assert.equal(recallLevel(fading, T), 'fading');
  assert.ok(r(forgetting) < 0.75); assert.equal(recallLevel(forgetting, T), 'forgetting');
  assert.equal(recallTone('new'), 'neutral'); assert.equal(recallTone('fading'), 'yellow');
});
test('a legacy-only card shows recall, not new', () => {
  assert.notEqual(recallLevel({ familiarity: 80, familiarityAt: T - DAY }, T), 'new');
});
test('tally leaves new cards out of the average', () => {
  const t = recallTally([fresh(10, 0), {}, {}], T);
  assert.equal(t.total, 3); assert.equal(t.newCount, 2); assert.equal(t.remembered, 1);
  assert.ok(t.average > 99);
  assert.equal(recallTally([{}], T).average, undefined);
});
test('not-remembered-only needs both kinds', () => {
  assert.equal(canStudyNotRememberedOnly([fresh(10, 0), {}], T), true);
  assert.equal(canStudyNotRememberedOnly([{}, {}], T), false);
  assert.equal(canStudyNotRememberedOnly([fresh(10, 0)], T), false);
});
test('set filter matches by level and never an empty set', () => {
  assert.equal(setMatchesRecall([], 'remembered', T), false);
  assert.equal(setMatchesRecall([fresh(10, 0)], 'remembered', T), true);
});
```
`setMatchesRecall`의 세트 판정은 지금 `matchesSetLevel`과 같은 방식(세트 평균의 단계)을 따른다. 평균이 없는(모두 새 카드) 세트는 어떤 필터에도 맞지 않는다.

- [ ] **Step 2: 실패 확인** — `node --test tests/memory.test.cjs` FAIL.
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인** — 전체 테스트, `pnpm typecheck`.
- [ ] **Step 5: 커밋** — `feat: add recall levels and set tallies`

### Task 3: 공용 오늘 복습 고르기

**Files:**
- Modify: `packages/types/src/index.ts`
- Test: `apps/web/tests/today.test.cjs`

이 Task는 공용 오늘 함수만 바꾸지 않는다(시그니처가 바뀌어 두 앱이 깨진다). 공용 함수를 새 이름으로 더하고, 앱 전환과 옛 함수 삭제는 Task 7에서 한다.

**Interfaces:**
- Consumes: Task 1 `effectiveMemory`
- Produces:
  - `type ReviewBundleKind = 'choice' | 'list'`, `REVIEW_BUNDLES: readonly ReviewBundleKind[] = ['choice', 'list']`, `REVIEW_BUNDLE_LABEL` (`4지선다 복습`/`리스트 고르기 복습`), `LIST_REVIEW_MIN_STABILITY = 21`
  - `interface ReviewPicks { day: string; bundles: Record<ReviewBundleKind, string[]>; done: ReviewBundleKind[] }`, `isReviewBundleKind`
  - `pickReviewBundles(cards: Card[], hasListItems: (card: Card) => boolean, now: number): ReviewPicks['bundles']`
  - `refreshReviewPicks(saved: ReviewPicks | undefined, cards, hasListItems, now): ReviewPicks` (지금 `refreshTodayPicks` 규칙: 새 날이면 새로, 같은 날이면 카드가 든 묶음 유지, 저장된 id가 0개이고 완료 아닌 묶음만 채움, 다른 묶음 카드 제외)
  - `markReviewDone(picks, kind, day)`, `liveBundleIds`, `bundlePool`, `startTodaySession`은 묶음 종류 타입만 바꿔 다시 쓴다(Task 7에서 옛 타입 삭제 시 이름 유지).
  - 보관된 폴더 카드 제외는 지금 `pickTodayBundles`가 하는 방식 그대로.
  - memory 대신 `effectiveMemory(card)`를 쓴다(옛 점수 카드도 첫날부터 복습에 나온다).

- [ ] **Step 1: 실패하는 테스트** — `today.test.cjs`에 추가(옛 테스트는 Task 7에서 지운다).

```js
const mem = (dueOffsetDays, stability = 5) => ({ stability, difficulty: 5, due: NOW + dueOffsetDays * DAY, lastReview: NOW - 10 * DAY, reps: 2, lapses: 0 });
// NOW = new Date(2027, 0, 10, 12).getTime() (기기 시간 정오), END = new Date(2027, 0, 11).getTime()
test('today picks cards due before tomorrow', () => {
  // a: due END-60000, b: due END, c: due NOW-3*DAY, n: memory 없음 → choice === ['c','a'], list === []
});
test('stable cards with list items go to list review', () => {
  // s21L: stability 21 + 리스트 있음 → list; s20L: 20.9 + 리스트 있음 → choice; s21: 21 + 리스트 없음 → choice
  // 모두 due NOW-DAY. list === ['s21L'], choice === ['s20L','s21'] (due 같으면 id 순)
});
test('review bundles sort by due, then id, and never share a card', () => {
  // due NOW-1d 'b','a', NOW-5d 'z' → choice === ['z','a','b']; choice ∩ list === []
});
test('legacy-only cards are due from their seeded date', () => {
  // { id:'L', familiarity: 30, familiarityAt: NOW - 2*DAY } (안정성 1일 → due 지남) → choice === ['L']
  // { id:'M', familiarity: 80, familiarityAt: NOW - 2*DAY } (21일 → due 안 됨) → 어느 묶음에도 없음
});
test('refreshReviewPicks keeps the day and fills only empty bundles', () => {
  // 같은 day의 saved {choice:['a'], list:[]}에 새 후보 'b'(choice), 'S'(list) → choice === ['a'], list === ['S']
  // saved.done === ['list']이고 list가 비어 있으면 채우지 않음; day가 바뀌면 새로 뽑음
});
```
각 테스트는 주석의 기대 id 배열을 `assert.deepEqual`로 확인한다.

- [ ] **Step 2: 실패 확인** — `node --test tests/today.test.cjs` FAIL.
- [ ] **Step 3: 구현.** "오늘 끝" = `localDay(now)` 다음 날 기기 시간 0시.
- [ ] **Step 4: 통과 확인** — 전체 테스트, `pnpm typecheck`.
- [ ] **Step 5: 커밋** — `feat: pick today's review bundles from FSRS due dates`

### Task 4: 웹 퀴즈 반영과 동기화

**Files:**
- Modify: `apps/web/src/store/slices/cardSlice.ts`, `store/types.ts`, `store/accountStorage.ts`, `store/syncQueue.ts`(필요 시), `services/flashcardService.ts`, `components/study/QuizView.tsx`, `components/study/ListQuizView.tsx`
- Test: `apps/web/tests/store.test.cjs`, `learnedSync.test.cjs`, `quiz.test.cjs`, `listQuiz.test.cjs`

**Interfaces:**
- Consumes: Task 1 전부
- Produces: store 액션 `recordReview(id: string, event: FamiliarityEvent): Promise<void>` (옛 `recordFamiliarity` 대체). 카드의 `memory`를 `reviewMemory(effectiveMemory(card), gradeOf(event), Date.now())`로 바꾸고 진행 변경으로 대기열에 넣는다. `familiarity*`는 건드리지 않는다.

- [ ] **Step 1: 실패하는 테스트**
  - `store.test.cjs` `recordReview stores memory and queues a progress write`: 새 카드에 `{kind:'choice',correct:true}` → `memory.reps === 1`, 진행 전용 대기열에 id, `familiarity` 그대로 undefined.
  - `store.test.cjs` `a legacy-only card is not queued after load`: 원격에서 `{familiarity: 80, familiarityAt: 1}`만 있는 카드를 받은 뒤 대기열이 비어 있고 store 카드에 `memory`가 없다.
  - `learnedSync.test.cjs` `progress write sends memory only`: memory 있는 카드의 진행 전용 쓰기 payload가 `{ memory }` 하나다.
  - `learnedSync.test.cjs` `queued legacy progress still sends familiarity`: memory 없는 대기 카드는 지금 payload(`familiarity`, `familiarityAt`, `learned: deleteField`)를 보낸다.
  - `learnedSync.test.cjs` `content write keeps remote memory`: 이 기기에서 진행을 바꾸지 않은 카드의 콘텐츠 쓰기 데이터에 `memory` 키가 없다. 바꾼 카드에는 있다.
  - 읽기: 서버 문서의 `memory`가 `memoryFromStored`를 거친다(망가진 값은 버림). `accountStorage`의 로컬 저장소도 같다.
  - `quiz.test.cjs`/`listQuiz.test.cjs`: 지금 `recordFamiliarity` 호출 검증을 `recordReview(cardId, event)`로 바꾸고, 첫 답만 반영·다시 풀기 미반영을 유지한다.
- [ ] **Step 2: 실패 확인** — `cd apps/web && node --test tests/*.test.cjs` FAIL.
- [ ] **Step 3: 구현.** 진행 전용 payload: `card.memory ? { memory: card.memory } : <지금 payload>`. 콘텐츠 쓰기의 진행 필드 포함 규칙은 `progressChangedCardIds`에 있을 때만 `memory`를 싣는 것으로 바꾼다. `hasListItems` 인자는 더 이상 필요 없으니 퀴즈 화면 호출에서 뺀다.
- [ ] **Step 4: 통과 확인** — 웹 테스트, `pnpm typecheck`.
- [ ] **Step 5: 커밋** — `feat(web): record quiz answers as FSRS memory`

### Task 5: 모바일 퀴즈 반영과 동기화

**Files:**
- Modify: `apps/mobile/src/core/store.ts`, `core/types.ts`, `platform/cloud.ts`, `platform/mockData.ts`, `ui/Quiz.tsx`, `ui/ListQuiz.tsx`
- Test: `apps/mobile/tests/store.test.cjs`, `cloud.test.cjs`, `study.test.cjs`

**Interfaces:**
- Consumes: Task 1, Task 4와 같은 `recordReview(id, event)` 이름·동작.

- [ ] **Step 1: 실패하는 테스트** — Task 4 Step 1과 같은 다섯 경우를 모바일 하네스로(`learnedOnly` 대기열, `progressChanged`, `cloud.ts` payload, `CardInput`에 `memory?`). 테스트 이름도 같게.
- [ ] **Step 2: 실패 확인** — `pnpm --filter @flashcards/mobile test` FAIL.
- [ ] **Step 3: 구현.** `CardInput`의 진행 필드 제외 목록에 `memory`를 더한다.
- [ ] **Step 4: 통과 확인** — 모바일 테스트, `pnpm typecheck`.
- [ ] **Step 5: 커밋** — `feat(mobile): record quiz answers as FSRS memory`

### Task 6: Firestore 규칙

**Files:**
- Modify: `firestore.rules`, `tests/firestore-card-sync.test.cjs`

- [ ] **Step 1: 테스트 추가** — `memory progress updates are validated`:
  - 허용: `updateDoc(target, { memory: valid })`
  - 거부: `stability: 0`, `difficulty: 0.5`, `difficulty: 11`, `due: 1.5`, `reps: -1`, `lapses: 1.5`, 키 누락, 키 추가(`extra: 1`), 맵 아님(`memory: 5`), `{ memory: valid, termRichText: 'x' }`, 다른 사용자.
  - 콘텐츠 쓰기(생성 · `contentVersion` 올리는 갱신)에 잘못된 `memory`가 실리면 거부, 올바르면 허용.
- [ ] **Step 2: 규칙 수정** — `isProgressUpdate`의 허용 키에 `'memory'`, `validMemory(m)` 함수(키 정확히 여섯 개, 위 범위). 생성·콘텐츠 갱신에 `(!('memory' in request.resource.data) || validMemory(request.resource.data.memory))`.
- [ ] **Step 3: 실행 시도** — `pnpm test:firestore`. Java가 없으면 실패 메시지를 그대로 보고하고 넘어간다. 규칙 문법은 Firebase MCP `firebase_validate_security_rules`로 검사한다.
- [ ] **Step 4: 커밋** — `feat(rules): validate card memory`

### Task 7: 오늘 탭을 오늘 복습으로 전환 (웹 + 모바일)

**Files:**
- Modify: 웹 `components/dashboard/TodayBundles.tsx`, `components/dashboard/DashboardView.tsx`, `components/study/TodaySession.tsx`, `components/study/StudyView.tsx`, `hooks/useTodayPicks.ts`, `hooks/useQuizSource.ts`, `services/todayStorage.ts`, `routing.ts`, `App.tsx`; 모바일 `ui/TodayBundles.tsx`, `ui/TodaySession.tsx`, `ui/useTodayPicks.ts`, `ui/useQuizSource.ts`, `ui/navigation.ts`, `ui/Study.tsx`, `ui/Dashboard.tsx`, `app/App.tsx`, `core/types.ts`; 공용 `index.ts`(옛 오늘 함수·상수 삭제)
- Test: 웹 `today.test.cjs`, `routing.test.cjs`; 모바일 해당 테스트

**Interfaces:**
- Consumes: Task 3 전부
- 정리: 옛 `TodayBundleKind`, `TODAY_BUNDLES`, `TODAY_BUNDLE_SIZE/LABEL/METHOD`, `TODAY_STALE_MS`, `TODAY_POLISH_MIN`, `pickTodayBundles`, `refreshTodayPicks`, `markTodayDone`을 지우고, 앱은 Task 3 이름을 쓴다.

- [ ] **Step 1: 테스트 수정** — `today.test.cjs`에서 옛 묶음 테스트(weak/stale/new/polish)를 지우고 남은 저장·훅 테스트를 새 종류로 바꾼다:
  - `today picks are stored per account and ignore broken data`: 키 `flashcards_today_v2:…`. 옛 v1 값이나 옛 종류(`weak`)가 든 값은 무시하고 새로 뽑는다.
  - `routing.test.cjs`: `/today/choice/quiz` → 4지선다, `/today/list/quiz` → 리스트 고르기. `/today/weak/study`, `/today/choice/study`는 오늘 탭으로(없는 화면). `viewUrl` 왕복.
  - 모바일: 저장된 `today`의 종류가 `choice`/`list`가 아니면 버림.
- [ ] **Step 2: 실패 확인.**
- [ ] **Step 3: 구현.**
  - 오늘 탭: 제목 "오늘 복습할 카드", 묶음 카드 두 개(이름, 장수, 시작/다시 하기, 완료 표시). 0장 묶음 숨김. 둘 다 0장이면: memory 있는 카드(`effectiveMemory`)가 하나라도 있으면 `오늘 복습을 모두 마쳤어요`, 없으면 `세트에서 퀴즈를 풀면 복습 일정이 생겨요`. 이어서 학습·최근 세트는 그대로.
  - 시작: `choice`는 바로 4지선다, `list`는 바로 리스트 고르기. 학습 단계와 학습 완료 화면의 오늘 묶음 "4지선다 풀기" 연결은 지운다(세트·폴더 학습 코드는 건드리지 않는다).
  - 완료 기록, 하루 고정, 오답 보기 풀, "퀴즈를 만들 수 없어요"는 지금 동작 그대로.
- [ ] **Step 4: 통과 확인** — 웹·모바일 테스트, `pnpm typecheck`. 웹 미리보기(`preview_start` "web")에서 오늘 탭 → 4지선다 복습 시작 → 결과 화면 → 완료 표시를 확인한다.
- [ ] **Step 5: 커밋** — 웹 `feat(web): show today's review bundles`, 모바일 `feat(mobile): show today's review bundles` (두 커밋, 공용 삭제는 첫 커밋에).

### Task 8: 화면 숫자를 기억 확률로, 옛 점수 코드 삭제

**Files:**
- Modify: 웹 `components/common/FamiliarityBadge.tsx`, `components/set/{SetCard,SetCardPreviewItem,SetDetailView,AllSetsView}.tsx`, `components/folder/{AllFoldersView,FolderDetailView}.tsx`, `components/dashboard/DashboardView.tsx`, `components/account/AccountView.tsx`, `components/study/{StudyComplete,StudyView,QuizView,ListQuizView}.tsx`, `hooks/useStudySession.ts`; 모바일 `ui/kit.tsx`, `ui/{CollectionSurface,Dashboard,Account,SetDetail,SetLibrary,SetTile,StudySetup,Study}.tsx`, `core/{content,study}.ts`, `useSetTallies`; 공용 `index.ts`; 문서 두 개(대체 표시 한 줄)
- Test: 웹 `familiarity.test.cjs`(옛 점수 테스트 삭제, 남는 `claimFirstAnswer`·`familiarityFromLegacy`·`listQuizEvent` 테스트는 `memory.test.cjs`로 옮기고 파일 삭제), 웹 화면 테스트, 모바일 `folder-study.test.cjs` 등

**Interfaces:**
- Consumes: Task 2 전부
- 삭제: `applyFamiliarity`, `CHOICE_QUIZ_CEILING`, `FAMILIARITY_LEARNING`, `FAMILIARITY_FAMILIAR`, `FamiliarityLevel`, `familiarityLevel`, `averageFamiliarity`, `SetTally`, `EMPTY_SET_TALLY`, `tallyBySet`, `familiarityTone`, `SetLevelFilter`, `cardMatchesLevel`, `matchesSetLevel`, `unfamiliarCount`, `canStudyUnfamiliarOnly`. 남김: `FamiliarityEvent`, `FamiliarityTone`, `LEGACY_LEARNED_FAMILIARITY`, `familiarityFromLegacy`, `listQuizEvent`, `claimFirstAnswer`.

- [ ] **Step 1: 테스트 수정** — 화면 테스트의 점수 기대값을 바꾼다:
  - 웹 배지: memory 있는 카드 `기억 확률 N%`, 없는 카드 `새 카드`. 색 클래스는 `recallTone` 기준(`familiarityClasses`를 `recallClasses(level)`로).
  - 세트 카드·대시보드·계정: 평균은 memory 있는 카드만, 새 카드 있으면 `새 카드 N장`. 모두 새 카드면 평균 숫자 없이 `새 카드 N장`.
  - 거르기 메뉴 이름: `잊어 가는 중` / `흐려지는 중` / `잘 기억함`.
  - "익숙하지 않은 카드만 학습" 토글은 `canStudyNotRememberedOnly`, 거른 카드는 초록이 아닌 카드(새 카드 포함). 토글 문구는 그대로 둔다.
  - 모바일 `folder-study.test.cjs`: kit mock `familiarityColors` → `recallColors`, 결과 링 `stroke`가 단계 색.
- [ ] **Step 2: 실패 확인.**
- [ ] **Step 3: 구현.** 각 화면은 렌더마다 `const now = Date.now()`를 한 번 정해 그 화면의 모든 계산에 넘긴다(세트 목록 집계 훅은 화면 단위 `now`를 받는다). "친숙도", "N점", "100점" 같은 점수 문구를 남기지 않는다. 노랑은 기존 `caution` 토큰. 친숙도·오늘 묶음 설계 문서 맨 위에 `> 2026-12-18 FSRS 복습 설계(2026-12-18-fsrs-review-design.md)로 대체됨.` 한 줄.
- [ ] **Step 4: 통과 확인** — 웹·모바일 테스트, `pnpm typecheck`, `grep -rnE "familiarityLevel|averageFamiliarity|applyFamiliarity|친숙도|[0-9]+점" apps packages --include=*.ts --include=*.tsx`가 비어 있음(남은 `familiarity` 단어는 이전용 읽기·진행 전용 옛 payload뿐). 웹 미리보기에서 배지·세트 목록·대시보드를 라이트/다크로 확인.
- [ ] **Step 5: 커밋** — 웹·모바일·공용 삭제를 나눠 커밋.
