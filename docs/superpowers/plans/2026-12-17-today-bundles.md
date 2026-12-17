# 오늘의 학습 묶음 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 오늘 탭에 전체 카드에서 뽑은 네 묶음(약한 카드 10 · 오래 안 본 카드 10 · 새 카드 10 · 100점까지 한 걸음 5)을 보여주고, 묶음마다 정해진 방식(학습→4지선다 / 4지선다 / 리스트 고르기)으로 기존 학습·퀴즈 화면에서 진행한다.

**Architecture:** 묶음 고르기·하루 고정·완료 기록은 `packages/types`의 순수 함수로 두고 웹·모바일이 같이 쓴다. 묶음 구성은 기기에 저장한다(웹 `localStorage`, 모바일 `Preferences.today`). 기존 학습·4지선다·리스트 고르기 화면이 `today` 시작점(묶음 종류 + 카드 id)을 받아, 문제는 묶음 카드로만 내고 오답은 그 카드들의 세트에서 뽑는다(`onlyIds`).

**Tech Stack:** TypeScript, React + Vite + Zustand(웹), React Native + react-navigation(모바일), `node --test` (.cjs, `harness.load`/`load`로 TS 로드)

**Spec:** `docs/superpowers/specs/2026-12-17-today-bundles-design.md` (선행: `docs/superpowers/specs/2026-12-17-card-familiarity-design.md`)

## Global Constraints

- 장수: 약한 카드 10, 오래 안 본 카드 10, 새 카드 10, 100점까지 한 걸음 5.
- 뽑는 순서 `weak → polish → stale → new`, 화면 순서 `weak → stale → new → polish`. 앞에서 뽑힌 카드는 뒤 후보에서 뺀다.
- 약한 카드: 평가된 카드 중 75점 미만(`FAMILIARITY_FAMILIAR`). 미평가 제외.
- 한 걸음: 70 ≤ 점수 < 100이고 리스트 항목이 있는 카드.
- 오래 안 본 카드: 평가된 카드 중 `now - (familiarityAt ?? 0) >= 72시간`.
- 새 카드: 미평가 카드, 세트 `createdAt` 최신 순 → 카드 `order` 순.
- 동점은 카드 id 오름차순으로 결정한다.
- 묶음 이름: `약한 카드` / `오래 안 본 카드` / `새 카드` / `100점까지 한 걸음`.
- 진행 방식 문구: `학습 → 4지선다` / `4지선다` / `학습 → 4지선다` / `리스트 고르기`.
- 하루 = 기기 시간대 `YYYY-MM-DD`. 카드가 든 묶음은 그날 바뀌지 않는다. 비어 있고 완료 안 된 묶음만 다시 채운다.
- 점수 반영은 기존 `recordFamiliarity` 경로와 세션 규칙(카드별 첫 답만, 다시 풀기 반영 안 함)을 그대로 쓴다.
- 묶음 학습은 `lastStudiedSetId`를 갱신하지 않는다.
- 각 Task가 끝나면 `pnpm --filter @flashcards/web test`, `pnpm --filter @flashcards/mobile test`, `pnpm typecheck`가 통과해야 한다(해당 앱을 건드린 경우).

## Review Focus

1. **퀴즈를 풀어 점수가 바뀐 직후 오늘 탭으로 돌아옴:** 묶음 구성과 장수가 그대로여야 한다. → Task 1 `refreshTodayPicks keeps non-empty bundles after scores change`
2. **묶음 카드가 모두 삭제됨:** 묶음은 0장으로 숨겨지고 다시 채워지지 않는다(완료 아닌 빈 묶음 채우기와 구별). → Task 1 `deleted cards are dropped, not refilled` — `liveBundleIds`가 빈 배열이어도 `refreshTodayPicks`는 저장된 id가 남아 있는 묶음을 채우지 않는다(채움 조건은 "저장된 id가 0개").
3. **자정을 넘겨 끝낸 어제 세션:** 오늘 묶음을 완료로 만들지 않는다. → Task 1 `markTodayDone ignores another day`
4. **첫 동기화 전 오늘 탭 진입:** 빈 묶음을 저장하지 않는다. → Task 2 `useTodayPicks waits for initial sync`
5. **묶음 카드가 너무 적어 4지선다를 못 만듦(예: 2장, 같은 세트 1개):** 기존 "퀴즈를 만들 수 없어요" 화면이 나오고 오류가 나지 않는다. → Task 4 Step 의 수동 확인 + Task 1 `bundlePool` 테스트로 풀에 세트 카드 전체가 들어가는지 확인.

---

## File Structure

| 파일 | 역할 |
|---|---|
| `packages/types/src/index.ts` (수정) | 묶음 타입·상수·고르기/갱신/완료/풀 함수, `ViewMode`의 `today-study`·`today-quiz` |
| `apps/web/tests/today.test.cjs` (신규) | 공용 함수 테스트 |
| `apps/web/src/services/todayStorage.ts` (신규) | 웹 저장소 읽기/쓰기 |
| `apps/web/src/hooks/useTodayPicks.ts` (신규) | 웹: 로드 완료 대기, 갱신, 포커스 시 날짜 확인, 완료 기록 |
| `apps/web/src/routing.ts` (수정) | `/today/:bundle/study`, `/today/:bundle/quiz` |
| `apps/web/src/components/study/{StudyView,QuizView,ListQuizView,StudyComplete}.tsx`, `apps/web/src/hooks/useStudySession.ts` (수정) | `today` 시작점 |
| `apps/web/src/App.tsx` (수정) | 오늘 라우트 렌더, 나가기, 완료 기록 |
| `apps/web/src/components/dashboard/TodayBundles.tsx` (신규), `DashboardView.tsx` (수정) | 오늘 탭 묶음 카드 |
| `apps/mobile/src/core/types.ts` (수정) | `Preferences.today` |
| `apps/mobile/src/ui/useTodayPicks.ts` (신규) | 모바일 훅 |
| `apps/mobile/src/ui/{Study,Quiz,ListQuiz}.tsx`, `apps/mobile/src/app/App.tsx` (수정) | `today` 시작점, 스택 화면 |
| `apps/mobile/src/ui/TodayBundles.tsx` (신규), `Dashboard.tsx` (수정) | 모바일 오늘 탭 |

---

### Task 1: 공용 묶음 로직

**Files:**
- Modify: `packages/types/src/index.ts` (파일 끝, 친숙도 함수들 뒤)
- Test: `apps/web/tests/today.test.cjs`

**Interfaces:**
- Produces:
  ```ts
  export type TodayBundleKind = 'weak' | 'stale' | 'new' | 'polish';
  export const TODAY_BUNDLES: readonly TodayBundleKind[];        // 화면 순서 ['weak','stale','new','polish']
  export const TODAY_BUNDLE_SIZE: Record<TodayBundleKind, number>; // 10/10/10/5
  export const TODAY_BUNDLE_LABEL: Record<TodayBundleKind, string>;
  export const TODAY_BUNDLE_METHOD: Record<TodayBundleKind, string>;
  export const TODAY_STALE_MS = 3 * 24 * 60 * 60 * 1000;
  export const TODAY_POLISH_MIN = 70;
  export interface TodayPicks { day: string; bundles: Record<TodayBundleKind, string[]>; done: TodayBundleKind[] }
  export function isTodayBundleKind(value: unknown): value is TodayBundleKind;
  export function localDay(now: number): string;                  // 기기 시간대 'YYYY-MM-DD'
  export function pickTodayBundles(cards: Card[], sets: Pick<CardSet,'id'|'createdAt'>[], hasListItems: (card: Card) => boolean, now: number, only?: TodayBundleKind[], exclude?: Set<string>): Record<TodayBundleKind, string[]>;
  export function refreshTodayPicks(saved: TodayPicks | undefined, cards: Card[], sets: Pick<CardSet,'id'|'createdAt'>[], hasListItems: (card: Card) => boolean, now: number): TodayPicks; // 바뀐 게 없으면 saved 그대로(같은 객체)
  export function markTodayDone(picks: TodayPicks, kind: TodayBundleKind, day: string): TodayPicks; // day가 다르거나 이미 done이면 picks 그대로
  export function liveBundleIds(picks: TodayPicks, kind: TodayBundleKind, cards: Pick<Card,'id'>[]): string[]; // 저장 순서 유지, 삭제된 카드 제외
  export function bundlePool<T extends Pick<Card,'id'|'setId'>>(cards: T[], ids: string[]): T[]; // ids 카드가 속한 세트들의 모든 카드
  ```
  `pickTodayBundles`의 `only`는 채울 묶음(기본 전부, `only`에 없는 묶음은 `[]`), `exclude`는 후보에서 뺄 카드 id다. 뽑는 순서는 항상 `weak → polish → stale → new`.

- [ ] **Step 1: 실패하는 테스트 작성** — `apps/web/tests/today.test.cjs`, `familiarity.test.cjs`처럼 `require(path.resolve(__dirname, '../../../packages/types/src/index.ts'))`. 고정 `now = Date.UTC(2026, 11, 17, 3)`, `DAY = 86400000`, `has = (card) => !card.noList`.
  - `weak takes rated cards under 75, lowest first, at most 10`: 점수 0..80인 카드 12장(+ 미평가 1장) → `weak`는 75 미만 10장, 오름차순, 미평가 없음.
  - `ties break by familiarityAt then id`: 같은 점수 3장의 순서 확인.
  - `polish takes 70-99 with list items, highest first, at most 5; 70-74 already in weak are not repeated`: 점수 72(약한 카드에 들어감), 85, 90, 99, 100, 95(noList) → `polish = [99, 90, 85]`의 id. (약한 카드 후보가 10장을 넘지 않는 데이터로 72가 weak에 들어가게 한다.)
  - `stale takes rated cards answered 72h+ ago, oldest first; missing familiarityAt counts as oldest`: `familiarityAt`이 `now-71h`, `now-72h`, `now-10*DAY`, 없음 → `[없음, 10일, 72h]`, 71h는 제외.
  - `new takes unrated cards from the newest set first, then card order`: 세트 A(createdAt 1), B(createdAt 2), 카드 order 섞어서 → B 카드 order 순, 다음 A.
  - `no card is in two bundles`: 모든 묶음 id 합집합 크기 = 길이 합.
  - `refreshTodayPicks picks fresh on a new day and keeps non-empty bundles after scores change`: 첫 호출 결과 `p`; 카드 점수를 바꾼 뒤 같은 날 다시 호출 → `assert.equal(result, p)`(같은 객체).
  - `empty, not-done bundles fill when candidates appear`: 미평가 카드 없이 시작(`new` 비어 있음) → 미평가 카드 추가 후 갱신 → `new`가 채워지고 다른 묶음은 그대로, 다른 묶음 id는 `new`에 없음. `done`에 `new`가 있으면 채우지 않음.
  - `deleted cards are dropped, not refilled`: `weak`의 카드를 모두 삭제 → `liveBundleIds(p,'weak',cards)`는 `[]`, `refreshTodayPicks`는 `p` 그대로.
  - `markTodayDone ignores another day`: `markTodayDone(p,'weak','2026-12-16')`은 `p` 그대로, 오늘 날짜면 `done`에 `weak` 추가, 두 번 해도 한 번만.
  - `bundlePool returns every card of the bundle's sets`: 세트 s1(3장), s2(2장), s3(1장)에서 ids `[s1의 1장, s2의 1장]` → s1·s2의 5장.
  - `localDay uses the device time zone`: `localDay(new Date(2026, 0, 2, 23, 59).getTime()) === '2026-01-02'`.

- [ ] **Step 2: 실패 확인** — Run: `cd apps/web && node --test tests/today.test.cjs` · Expected: FAIL (`pickTodayBundles is not a function` 등)

- [ ] **Step 3: 구현** — `packages/types/src/index.ts`에 위 Interfaces 그대로. `refreshTodayPicks`: `saved`가 없거나 `saved.day !== localDay(now)`면 `{ day, bundles: pickTodayBundles(...), done: [] }`. 같은 날이면 `bundles[k].length === 0 && !done.includes(k)`인 묶음만 `only`로, 나머지 묶음의 모든 id를 `exclude`로 넘겨 채운다. 채운 결과가 전부 비어 있으면 `saved`를 그대로 돌려준다.

- [ ] **Step 4: 통과 확인** — Run: `cd apps/web && node --test tests/today.test.cjs && cd ../.. && pnpm --filter @flashcards/types typecheck` · Expected: PASS

- [ ] **Step 5: 커밋**
  ```bash
  git add packages/types/src/index.ts apps/web/tests/today.test.cjs
  git commit -m "feat: pick today's study bundles from familiarity scores"
  ```

### Task 2: 웹 저장과 `useTodayPicks`

**Files:**
- Create: `apps/web/src/services/todayStorage.ts`, `apps/web/src/hooks/useTodayPicks.ts`
- Test: `apps/web/tests/today.test.cjs` (추가)

**Interfaces:**
- Consumes: Task 1의 `TodayPicks`, `refreshTodayPicks`, `markTodayDone`, `isTodayBundleKind`
- Produces:
  ```ts
  // todayStorage.ts
  export const todayStorageKey = (uid?: string) => `flashcards_today_v1:${uid ? `user:${uid}` : 'guest'}`;
  export function loadTodayPicks(uid?: string): TodayPicks | undefined; // 깨진 JSON·모양이 다르면 undefined
  export function saveTodayPicks(uid: string | undefined, picks: TodayPicks): void; // 저장 실패는 무시
  // useTodayPicks.ts
  export function useTodayPicks(): { picks: TodayPicks | null; markDone: (kind: TodayBundleKind, day: string) => void };
  ```
  `picks`는 `!isAuthInitialized || (user && !isInitialSyncComplete)`인 동안 `null`. 카드 판정은 `cardListItems(card).length > 0` (`apps/web/src/utils/search.ts`). `cards`·`sets`가 바뀔 때와 `window` `focus`/`visibilitychange`(보일 때)에 `refreshTodayPicks`를 다시 부르고, 결과가 저장값과 다른 객체일 때만 저장한다.

- [ ] **Step 1: 실패하는 테스트 작성** — `today.test.cjs`에 `createHarness()`의 `load`/`localStorage` 사용(`setSort.test.cjs` 참고), 훅은 `hookRenderer.cjs`(`setSortPreference.test.cjs` 참고).
  - `today picks are stored per account and ignore broken data`: guest와 `u1`에 각각 저장 → 각각 읽힘; 키에 `'{'` 저장 → `undefined`.
  - `useTodayPicks waits for initial sync`: 로그인 사용자 + `isInitialSyncComplete=false` → `picks === null`, 저장소에 아무것도 없음; `true`로 바꾸고 다시 렌더 → `picks.day`가 오늘, 저장됨.
  - `useTodayPicks keeps the day's bundles when scores change`: 렌더 후 카드 점수 변경 → 같은 `picks.bundles`.
  - `markDone records only the current day`.

- [ ] **Step 2: 실패 확인** — Run: `cd apps/web && node --test tests/today.test.cjs` · Expected: FAIL (모듈 없음)

- [ ] **Step 3: 구현** — 위 Interfaces대로.

- [ ] **Step 4: 통과 확인** — Run: `pnpm --filter @flashcards/web test && pnpm --filter @flashcards/web typecheck` · Expected: PASS

- [ ] **Step 5: 커밋** — `git commit -m "feat(web): keep today's bundles per device and day"` (변경 파일만 add)

### Task 3: 오늘 라우트 (공용 `ViewMode` + 웹 라우팅)

**Files:**
- Modify: `packages/types/src/index.ts` (`ViewMode`), `apps/web/src/routing.ts`
- Test: `apps/web/tests/routing.test.cjs`

**Interfaces:**
- Produces: `ViewMode`에 `| { type: 'today-study'; bundle: TodayBundleKind } | { type: 'today-quiz'; bundle: TodayBundleKind; mode?: QuizMode }`. 모바일 `Route`는 `ViewMode`에서 오므로 자동으로 생긴다(Task 6에서 스택 화면 추가).
  - URL: `/today/:bundle/study`, `/today/:bundle/quiz`, `/today/:bundle/quiz?mode=list`. `bundle`이 `isTodayBundleKind`가 아니면 `resolveView`는 `null`.
  - `routeStatus`: 기존 규칙 그대로(세트·폴더 id가 없으니 동기화 끝나면 `ready`).

- [ ] **Step 1: 실패하는 테스트 작성** — 기존 왕복 테스트의 `views`에 `{ type: 'today-study', bundle: 'weak' }`, `{ type: 'today-quiz', bundle: 'stale' }`, `{ type: 'today-quiz', bundle: 'polish', mode: 'list' }` 추가. 새 테스트 `unknown today bundles are not found`: `resolveView('/today/other/study') === null`.
- [ ] **Step 2: 실패 확인** — Run: `cd apps/web && node --test tests/routing.test.cjs` · Expected: FAIL
- [ ] **Step 3: 구현** — `routes` 배열에 두 경로, `resolveView`/`viewUrl`에 두 case.
- [ ] **Step 4: 통과 확인** — Run: `pnpm --filter @flashcards/web test && pnpm typecheck` · Expected: PASS (모바일 typecheck가 새 `ViewMode` 때문에 `StackParams`에서 깨지면 Task 6 전까지 `App.tsx` 스택에 화면이 없어도 타입은 통과해야 한다. 깨지면 이 Task에서 원인을 고친다.)
- [ ] **Step 5: 커밋** — `git commit -m "feat(web): add today bundle routes"`

### Task 4: 웹 학습·퀴즈 화면의 `today` 시작점과 App 연결

**Files:**
- Modify: `apps/web/src/hooks/useStudySession.ts`, `apps/web/src/components/study/StudyView.tsx`, `StudyComplete.tsx`, `QuizView.tsx`, `ListQuizView.tsx`, `apps/web/src/App.tsx`
- Test: `apps/web/tests/folderStudy.test.cjs` (오늘 묶음 케이스 추가)

**Interfaces:**
- Consumes: Task 1 `liveBundleIds`, `bundlePool`, `TODAY_BUNDLE_LABEL`; Task 2 `useTodayPicks`; Task 3 view 타입
- Produces: 세 화면과 `useStudySession`에 선택 prop `today?: { bundle: TodayBundleKind; ids: string[] }`. 있으면 `setId`/`folderId`는 쓰지 않는다.
  - 학습: 카드는 `ids` 순서, 섞지 않음, `onlyDifficult` 무시, `lastStudiedSetId` 갱신 안 함, 제목 `TODAY_BUNDLE_LABEL[bundle]`, 카드별 세트 이름은 폴더 학습과 같은 방식.
  - `StudyComplete`에 선택 prop `nextStep?: { label: string; onClick: () => void }`. 있으면 주 버튼으로 보여준다. 오늘 묶음 학습에서는 `{ label: '4지선다 풀기', onClick }` → `today-quiz`(같은 묶음)로 이동. "세트로 돌아가기"는 "오늘로 돌아가기"가 되어 대시보드로.
  - 퀴즈 두 화면: 풀은 `bundlePool(cards, ids)`, 문제는 `onlyIds: ids`. 퀴즈 방식 바꾸기 같은 세트 전용 동작은 숨긴다. 결과 화면에 처음 도달하면 선택 prop `onFinished?: () => void` 호출.
  - `App.tsx`: 진입 시 `useTodayPicks().picks`의 `day`와 `liveBundleIds`를 고정(세션 동안 바뀌지 않게 `useState` 초기값으로). `onFinished` → `markDone(bundle, 시작할 때의 day)`. `onExit` → 대시보드. `immersive`에 두 view 포함. `picks`가 `null`이면 기존 로딩 화면.
  - 학습 완료 화면의 평균 점수는 묶음 카드의 평균.

- [ ] **Step 1: 실패하는 테스트 작성** — `folderStudy.test.cjs`에 `today study keeps bundle order and does not remember the set`: 서로 다른 세트 카드 3장 ids `[c3, c1, c2]` → 세션 카드 순서 `[c3,c1,c2]`, 결과 후 `flashcard_last_studied_set_id` 저장 안 됨(기존 폴더 학습 테스트의 훅 렌더 방식 재사용).
- [ ] **Step 2: 실패 확인** — Run: `cd apps/web && node --test tests/folderStudy.test.cjs` · Expected: FAIL
- [ ] **Step 3: 구현** — 위 Interfaces대로.
- [ ] **Step 4: 통과 확인** — Run: `pnpm --filter @flashcards/web test && pnpm --filter @flashcards/web typecheck` · Expected: PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat(web): study and quiz today's bundles"`

### Task 5: 웹 오늘 탭 묶음 카드

**Files:**
- Create: `apps/web/src/components/dashboard/TodayBundles.tsx`
- Modify: `apps/web/src/components/dashboard/DashboardView.tsx`

**Interfaces:**
- Consumes: Task 1 상수, Task 2 `useTodayPicks`, Task 3 view 타입
- Produces: `TodayBundles({ onStart: (view: ViewMode) => void })`. `DashboardView`에 `onNavigate(view)`가 없으면 `App.tsx`에서 `navigate(viewUrl(view))`로 넘기는 prop을 하나 추가한다.
  - `TODAY_BUNDLES` 순서. 묶음마다 `liveBundleIds` 길이가 0이면 숨김. 카드에 이름, `N장`, `TODAY_BUNDLE_METHOD`, 버튼 `시작`(완료면 `완료` 표시 + 버튼 `다시 하기`).
  - 시작 대상: `weak`/`new` → `today-study`, `stale` → `today-quiz`, `polish` → `today-quiz` `mode: 'list'`.
  - `picks === null`이면 묶음 자리 스켈레톤. 네 묶음이 모두 0장이면 영역을 그리지 않는다(기존 빈 상태 안내가 보인다).
  - 기존 "이어서 학습" 히어로는 묶음 아래로 옮긴다.

- [ ] **Step 1: 구현**
- [ ] **Step 2: 검사** — Run: `pnpm --filter @flashcards/web test && pnpm --filter @flashcards/web typecheck` · Expected: PASS
- [ ] **Step 3: 브라우저 확인** — `preview_start`(`.claude/launch.json`의 웹 서버). 게스트로 샘플 세트 생성 → 오늘 탭에 새 카드 묶음만 보임 → 새 카드 시작 → 학습 끝 → `4지선다 풀기` → 결과 → 오늘 탭에서 `완료`·`다시 하기`. 콘솔 오류 없음. 스크린샷.
- [ ] **Step 4: 커밋** — `git commit -m "feat(web): show today's bundles on the today tab"`

### Task 6: 모바일 저장·훅·화면 시작점

**Files:**
- Modify: `apps/mobile/src/core/types.ts`, `apps/mobile/src/ui/Study.tsx`, `Quiz.tsx`, `ListQuiz.tsx`, `apps/mobile/src/app/App.tsx`
- Create: `apps/mobile/src/ui/useTodayPicks.ts`
- Test: `apps/mobile/tests/store.test.cjs`, `apps/mobile/tests/study.test.cjs`

**Interfaces:**
- Consumes: Task 1 함수, Task 3 `ViewMode`
- Produces:
  - `Preferences.today?: TodayPicks`. 저장은 기존 `store.setPreferences({ today })`.
  - `useTodayPicks(): { picks: TodayPicks | null; markDone(kind, day): void }` — store `ready` 전에는 `null`. `AppState`가 `active`가 될 때 날짜 확인. 판정은 `cardListItems(card).length > 0` (`core/content.ts`).
  - `Study`·`Quiz`·`ListQuiz`에 웹과 같은 `today?: { bundle; ids }`, `Quiz`/`ListQuiz`에 `onFinished?`, `Study`에 학습 완료 후 `4지선다 풀기`(→ `today-quiz`).
  - `App.tsx` 스택에 `today-study`, `today-quiz` 화면(기존 `study`/`quiz` 화면 옵션과 같게). 진입 시 `day`와 ids 고정, 나가기 → 오늘 탭.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `store.test.cjs`: `today picks persist in preferences` — `setPreferences({ today })` 후 다시 로드해도 같은 값.
  - `study.test.cjs`: `today sessions keep the given card order` — 묶음 순서로 정렬한 카드를 `startSession(cards, false, false, 1, ids)`에 넘기면 `ids` 순서 그대로.
- [ ] **Step 2: 실패 확인** — Run: `cd apps/mobile && node --test tests/store.test.cjs tests/study.test.cjs` · Expected: store 테스트 FAIL (study 테스트가 이미 통과하면 그대로 둔다: 순서는 호출자가 맞춘다)
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — Run: `pnpm --filter @flashcards/mobile test && pnpm --filter @flashcards/mobile typecheck` · Expected: PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat(mobile): study and quiz today's bundles"`

### Task 7: 모바일 오늘 탭 묶음 카드

**Files:**
- Create: `apps/mobile/src/ui/TodayBundles.tsx`
- Modify: `apps/mobile/src/ui/Dashboard.tsx`

**Interfaces:**
- Consumes: Task 6 `useTodayPicks`, `nav.go`
- Produces: 웹 Task 5와 같은 규칙(순서, 숨김, 완료, 시작 대상, 로딩, 히어로 아래로). `kit`·`theme` 토큰 사용.

- [ ] **Step 1: 구현**
- [ ] **Step 2: 검사** — Run: `pnpm --filter @flashcards/mobile test && pnpm --filter @flashcards/mobile typecheck` · Expected: PASS
- [ ] **Step 3: 시뮬레이터 확인** — iOS 시뮬레이터에 붙여 실행(목업 데이터의 다양한 점수로 네 묶음이 다 보이는지), 한 묶음을 끝까지 진행해 `완료` 확인. 스크린샷.
- [ ] **Step 4: 커밋** — `git commit -m "feat(mobile): show today's bundles on the today tab"`

### Task 8: 전체 확인

- [ ] Run: `pnpm typecheck && pnpm --filter @flashcards/web test && pnpm --filter @flashcards/mobile test` · Expected: 모두 PASS
- [ ] Run: `pnpm build:web` · Expected: 성공
