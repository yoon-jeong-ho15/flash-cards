# 모바일 기기 저장소 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 모바일 자료를 AsyncStorage 값 하나에서 SQLite(카드)와 파일(이미지)로 옮겨, 바뀐 것만 쓰고 크기 한도에 걸리지 않게 한다.

**Architecture:** `core/`에는 expo를 모르는 로직(`AccountStorage`, `ImageFiles`, 옮기기, 복구)을 두고, DB·파일 접근은 얇은 포트로 받는다. 앱은 `platform/`의 expo 어댑터를, 테스트는 `node:sqlite`와 `node:fs`를 연결한다. `FlashcardStore`의 직렬 큐와 "저장 → 화면 → 전송" 순서는 그대로 두고 저장 호출만 바꾼다.

**Tech Stack:** TypeScript, Expo SDK 58, `expo-sqlite`, `expo-file-system`, `node:test`, `node:sqlite`

**Spec:** [docs/superpowers/specs/2027-01-01-mobile-storage-design.md](../specs/2027-01-01-mobile-storage-design.md)

## Global Constraints

- 새 의존성은 `expo-sqlite` ~58.0.15, `expo-file-system` ~58.0.13 둘뿐이다. `apps/mobile/src/core/`는 expo와 react-native를 import하지 않는다.
- 카드, 대기열, 계정 정보는 한 트랜잭션으로 저장한다. 저장이 끝난 뒤에만 상태를 바꾼다.
- 읽지 못하면 던진다. 빈 자료로 시작하지 않는다. 옛 AsyncStorage 값은 읽기만 하고 쓰거나 지우지 않는다.
- 이미지 표기는 `local-image:<해시>.<확장자>`, 파일 이름은 `^[0-9a-f]{64}\.(png|jpg|gif|webp)$`만 받는다. DB와 상태에는 절대 경로를 넣지 않는다.
- 이미지 제한은 375,000바이트, 정리 유예는 24시간, 복구 읽기는 500,000자씩이다.
- WebView의 보안 속성과 CSP, 웹 저장소, Firestore 문서 형식, Storage 경로는 바꾸지 않는다.
- 문구: `사진 원본을 찾을 수 없어 뺐습니다`, `카드의 사진 원본을 찾을 수 없습니다`, `임시 저장본 N개를 옮기지 못했습니다`.
- 커밋 메시지는 `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`로 끝낸다. 푸시와 배포는 사용자가 요청할 때만 한다.
- 시작할 때의 기준은 모바일 249개, 웹 307개 테스트 통과다. 단일 테스트는 `apps/mobile`에서 `node --test tests/<이름>.test.cjs`로 돌린다.

## Review Focus

- 편집기가 이미지를 읽는 사이 다른 카드로 넘어가거나 저장한 경우: 앞 카드의 내용이 뒤 카드에 저장되지 않는다 (Task 6).
- 계정을 바꾼 뒤 닫힌 편집기가 임시 저장을 끝내는 경우: 원래 계정에 저장된다 (Task 5).
- 사진을 파일로 바꾸는 사이 계정이 바뀐 경우: 저장을 거절하고 새 계정에는 아무것도 생기지 않는다 (Task 5).
- 옮기는 중 저장 공간이 부족한 경우: 오류로 멈추고, 공간을 비운 뒤 다시 열면 끝까지 옮겨진다 (Task 4).
- 복구할 값에 한글과 이모지가 있고 500,000자 경계에 걸린 경우: 글자가 깨지지 않는다 (Task 4).

## 파일

| 파일 | 맡는 일 |
|---|---|
| `packages/shared/src/imageSync.ts` | 올리지 않은 이미지 찾기에 `local-image:` 추가 |
| `apps/mobile/src/core/localImages.ts` (새로) | 이름 검사, 카드 안의 이미지 주소 모으기·바꾸기 |
| `apps/mobile/src/core/imageFiles.ts` (새로) | 파일 저장, 읽기, 정리 |
| `apps/mobile/src/core/accountStorage.ts` (새로) | 표, 읽기, 달라진 것만 쓰기, 임시 저장본, 정리 대상 |
| `apps/mobile/src/core/legacySnapshot.ts` (새로) | `store.ts`에서 옮긴 `parseSnapshot`, 옛 자료 변환 |
| `apps/mobile/src/core/legacyRecovery.ts` (새로) | 큰 값을 나눠 읽기 |
| `apps/mobile/src/core/reuseItems.ts` (새로) | 내려받은 항목 중 내용이 같은 것은 기존 객체 쓰기 |
| `apps/mobile/src/core/{types,store}.ts` | 새 인터페이스와 연결 |
| `apps/mobile/src/platform/{database,files,legacyStorage}.ts` (새로) | expo 어댑터 |
| `apps/mobile/src/platform/{runtime,cloud,images}.ts` | 연결, 올리기, 사진 고르기 |
| `apps/mobile/src/editor/editorImages.ts` (새로), `RichText.tsx` | 편집기에 보낼 이미지 |
| `apps/mobile/src/ui/kit/images.tsx`, `ui/CardPreview.tsx`, `app/App.tsx` | 이미지 보기, 알림 |

순서: 1 → 2 → 3 → 4 → 5 → 6 → 7. 5까지만으로는 편집기가 기기 안 이미지를 보여주지 못하고, 편집해 저장하면 이미지가 빠질 수 있다. 6 전에는 배포하지도 실제 자료로 쓰지도 않는다.

---

### Task 1: 의존성 추가와 기기 확인

설계가 달라질 수 있는 네 가지를 먼저 확인한다. 시험 코드는 버린다.

**Files:**
- Modify: `apps/mobile/package.json`, `pnpm-lock.yaml`
- Modify: `docs/superpowers/specs/2027-01-01-mobile-storage-design.md` (확인 결과)

- [ ] **Step 1: 의존성을 넣는다** — `pnpm --filter @flashcards/mobile exec expo install expo-sqlite expo-file-system`. `package.json`의 두 버전이 Global Constraints와 맞고, `app.json`이 바뀌었다면 필요한 플러그인 항목뿐인지 본다.
- [ ] **Step 2: 시험 화면을 만든다.** 커밋하지 않는 `apps/mobile/spike.tsx`를 `index.js`에서 임시로 등록한다. **사용자의 휴대폰에 설치된 앱을 덮어쓰지 않도록 에뮬레이터에서만 한다.** 다음을 화면에 출력한다.
  1. AsyncStorage에 한글과 이모지가 섞인 3MB 값을 쓰고 읽은 결과와 오류 문구.
  2. `Paths.document`의 부모 아래 `databases/RKStorage`(있으면 `-wal`, `-journal`도)를 캐시로 복사하고, `openDatabaseAsync(이름, {}, 디렉터리)`로 복사본을 열어 `PRAGMA quick_check` → `substr` 읽기 → 원래 값과 비교한 결과.
  3. 카드 2,000장(각 약 800자): 지금 방식의 `JSON.stringify` + `setItem`과, 행 3개 트랜잭션(`WAL`, `synchronous = FULL`)을 각 20번 실행한 중앙값. 2,000행 읽기 + `JSON.parse` 시간.
- [ ] **Step 3: 에뮬레이터의 개발 빌드에서 실행한다** — `pnpm --filter @flashcards/mobile android`. 이어서 Expo Go에서 두 라이브러리의 열기·쓰기·읽기가 되는지 본다.
- [ ] **Step 4: 판단한다.** 결과를 설계의 "구현 전에 기기에서 확인할 것" 아래에 숫자와 오류 문구로 적는다.
  - 2가 실패하면 Task 4의 복구 어댑터만 바뀐다. 멈추고 사용자에게 작은 네이티브 코드로 할지 묻는다.
  - 3에서 새 방식의 답 저장이 지금보다 느리면 멈추고 사용자에게 알린다.
  - Expo Go에서 안 되면 멈추고 개발 방식을 사용자에게 묻는다.
- [ ] **Step 5: 시험 코드를 지우고 커밋한다.** `git status`에 `package.json`, `pnpm-lock.yaml`, 설계 문서(필요하면 `app.json`)만 남아야 한다 — `build(mobile): add expo-sqlite and expo-file-system`

### Task 2: 이미지 파일

**Files:**
- Modify: `packages/shared/src/imageSync.ts`
- Create: `apps/mobile/src/core/localImages.ts`, `apps/mobile/src/core/imageFiles.ts`, `apps/mobile/src/editor/editorImages.ts`
- Test: `apps/mobile/tests/{image-files,image-sync,editor-images}.test.cjs`

**Interfaces:**
- Consumes: `mapSources`, `imageFields`(`imageSync.ts`)
- Produces:

```ts
// packages/shared: 웹에는 이 표기가 없으므로 웹의 동작은 같다
export const LOCAL_IMAGE_PREFIX = 'local-image:';
export function cardDataImages(card: Card): string[]; // data: 와 local-image: 를 모두 찾는다

// core/localImages.ts
type ImageFields = Pick<Card, 'termRichText' | 'definitionRichText' | 'frontImageUrl' | 'backImageUrl' | 'imageUrl'>;
export const localImageRef: (name: string) => string;
export const localImageName: (url: string) => string | null; // 이름 규칙에 맞을 때만
export function cardImageUrls(card: ImageFields): string[];   // 모든 이미지 주소, 중복 없이
/** 카드의 data: 이미지를 저장하고 표기로 바꾼다. 바꿀 것이 없으면 같은 객체를 돌려준다. */
export function externalizeCard<T extends ImageFields>(card: T, save: (dataUrl: string) => Promise<string | null>): Promise<T>;
export const hasDataImages: (card: ImageFields) => boolean;

// core/imageFiles.ts
export interface FilePort {
  root: string; // 끝에 / 가 없는 file:// 주소
  write(path: string, bytes: Uint8Array): Promise<void>; // 상위 폴더를 만든다
  copy(fromUri: string, path: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
  read(path: string): Promise<Uint8Array>;
  readBase64(path: string): Promise<string>;
  exists(path: string): Promise<boolean>;
  remove(path: string): Promise<void>;
  list(dir: string): Promise<Array<{ name: string; modified: number }>>; // 폴더가 없으면 []
}
export interface ImageFiles {
  saveDataUrl(uid: string | undefined, dataUrl: string): Promise<string | null>; // 지원하지 않는 형식이나 깨진 base64면 null
  saveFile(uid: string | undefined, uri: string): Promise<string>;               // JPEG 파일
  uri(uid: string | undefined, name: string): string;
  owns(uri: string): boolean;                                                    // 이미지 폴더 안의 주소인가
  readDataUrl(uid: string | undefined, name: string): Promise<string | null>;    // 없으면 null, 읽기 실패는 던진다
  clean(uid: string | undefined, keep: ReadonlySet<string>): Promise<void>;
}
export function createImageFiles(port: FilePort, sha256: (bytes: Uint8Array) => Promise<string>, now?: () => number): ImageFiles;

// editor/editorImages.ts
export interface PreparedHTML { html: string; missing: number } // missing: 원본이 없어 뺀 이미지 수
/** isLocal: 이 기기의 파일을 읽어야 하는 주소인가. load: data: 주소, 원본이 없으면 null */
export function createEditorImages(isLocal: (url: string) => boolean, load: (url: string) => Promise<string | null>): {
  prepare(html: string): PreparedHTML | Promise<PreparedHTML>; // 읽을 이미지가 없으면 바로(동기) 돌려준다
  image(url: string): Promise<string | null>;
  canonical(html: string): string; // 편집기에 보냈던 data: 를 원래 주소로. 모르는 data: 는 그대로
};
```

- [ ] **Step 1: 실패하는 테스트를 쓴다.** `FilePort`는 임시 폴더 위의 `node:fs/promises`로 만들어 `tests/helpers.cjs`에 `nodeFiles()`로 둔다.

```js
const abc = 'data:image/jpeg;base64,YWJj';
const name = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad.jpg';

test('the same picture is stored once and read back as the same data URL', async () => {
  assert.equal(await images.saveDataUrl('a', abc), `local-image:${name}`);
  assert.equal(await images.saveDataUrl('a', abc), `local-image:${name}`);
  assert.deepEqual((await port.list('user-a')).map(file => file.name), [name]);
  assert.equal(await images.readDataUrl('a', name), abc);
  assert.equal(await images.readDataUrl(undefined, name), null); // 게스트 폴더는 따로다
});
```

  더 확인할 것:
  - `saveDataUrl('a', 'data:image/svg+xml;base64,YWJj')`와 `'data:image/png;base64,%%%'`는 `null`이고 파일이 생기지 않는다.
  - `port.write`나 `port.move`가 던지면 `saveDataUrl`도 던지고, 최종 이름의 파일은 없다.
  - `localImageName`은 `local-image:../../x.jpg`, 대문자 해시, `.svg`에 `null`을 준다. `readDataUrl`도 잘못된 이름을 읽지 않고 `null`을 준다.
  - uid가 `../b`여도 `uri`는 `root` 아래에 있다.
  - `owns`는 `uri()`의 결과에 참, `file:///etc/hosts`와 `${root}/../x`에 거짓이다.
  - `clean`: `keep`에 든 파일과 23시간 된 파일은 남고, 25시간 된 파일과 25시간 된 임시 파일은 지워진다. 다른 계정의 폴더는 그대로다.
  - `externalizeCard`: 첨부 필드 셋과 본문 두 곳의 같은 그림이 한 표기로 바뀌고 `save`는 한 번만 불린다. `save`가 `null`이면 원래 값이 남는다. 바꿀 것이 없으면 `result === card`다.
  - `image-sync.test.cjs`에 추가: `cardDataImages`가 첨부와 `<img src>`의 `local-image:`를 찾고, 본문 글자로 적힌 `local-image:`는 찾지 않는다.
  - `editor-images.test.cjs`: `local-image:`와 파일이 있는 원격 주소가 `data:`로 나가고 `canonical(prepare(html).html) === html`이다. 주소에 `&amp;`가 있어도 같다. 읽을 이미지가 없는 HTML의 `prepare`는 Promise가 아니다.
  - `load`가 `null`이면 그 `<img>`만 빠지고 앞뒤 글자는 그대로이며 `missing`은 1이다. `load`가 던지면 `prepare`도 던진다. 붙여 넣은 `data:`는 `canonical` 뒤에도 그대로다.
- [ ] **Step 2: 실패를 확인하고 구현한다** — `node --test tests/image-files.test.cjs tests/image-sync.test.cjs tests/editor-images.test.cjs`
  - 쓰기는 `<이름>.<임의 값>.tmp`에 쓰고 `move`한다. 계정 폴더는 `guest` 또는 `user-${encodeURIComponent(uid)}`이며 `encodeURIComponent`가 그대로 두는 `.`도 `%2E`로 바꾼다.
  - `readDataUrl`의 형식은 확장자로 정한다. `jpg`는 `image/jpeg`다.
- [ ] **Step 3: 통과를 확인한다** — 위 명령, `pnpm typecheck`, `pnpm --filter @flashcards/web test`(307개)
- [ ] **Step 4: 커밋** — `feat(mobile): keep card images as files named by their hash`

### Task 3: SQLite 저장소

**Files:**
- Create: `apps/mobile/src/core/accountStorage.ts`, `apps/mobile/src/core/reuseItems.ts`
- Modify: `apps/mobile/src/core/types.ts`
- Test: `apps/mobile/tests/account-storage.test.cjs`

**Interfaces:**
- Consumes: Task 2의 `ImageFiles`, `cardImageUrls`, `localImageName`, `externalizeCard`
- Produces:

```ts
// core/types.ts — 옛 imageCache와 Storage는 Task 5에서 지운다
export interface Snapshot { /* 기존 필드 */ imageNames?: Record<string, string> } // 원격 주소 → 파일 이름
export interface AccountStorage {
  /** skippedDrafts: 이번에 옮기지 못한 임시 저장본 수. 이미 옮긴 계정은 0 */
  load(uid?: string): Promise<{ snapshot: Snapshot; skippedDrafts: number }>;
  save(uid: string | undefined, before: Snapshot, after: Snapshot): Promise<void>;
  /** 쓰지 않는 이미지 주소와 파일을 지우고 남은 imageNames를 돌려준다. */
  cleanImages(uid: string | undefined, snapshot: Snapshot): Promise<Record<string, string>>;
  readDraft(key: string): Promise<Draft | null>;
  writeDraft(key: string, draft: Draft): Promise<void>;
  removeDraft(key: string): Promise<void>;
}

// core/accountStorage.ts
export interface Database {
  exec(sql: string): Promise<void>;
  run(sql: string, params: Array<string | number>): Promise<void>;
  all<T>(sql: string, params?: Array<string | number>): Promise<T[]>;
  transaction<T>(work: () => Promise<T>): Promise<T>; // 던지면 되돌린다
}
export interface LegacySource { getItem(key: string): Promise<string | null>; getAllKeys(): Promise<readonly string[]> }
export function createAccountStorage(options: { open: () => Promise<Database>; images: ImageFiles; legacy: LegacySource }): AccountStorage;

// core/reuseItems.ts — 값이 같은 항목은 before의 객체로 바꾼다. 순서까지 모두 같으면 before 배열을 돌려준다
export function reuseItems<T extends { id: string }>(before: T[], after: T[]): T[];
```

  임시 저장본 함수는 설계와 달리 `uid`를 받지 않는다. 키가 `flashcards_mobile_v2:<계정>:draft:...`로 이미 계정을 담고 있고, 계정을 바꾼 뒤 끝나는 저장도 원래 계정에 들어가야 하기 때문이다.

- [ ] **Step 1: 테스트용 DB를 만든다.** `tests/helpers.cjs`에 `nodeDatabase(path = ':memory:')`를 둔다. `node:sqlite`의 `DatabaseSync`를 `Database`로 감싸고, 실행한 `run`을 `[sql, params]`로 `log` 배열에 남긴다.
- [ ] **Step 2: 실패하는 테스트를 쓴다.** 옛 값이 없는 `legacy`(`getItem → null`, `getAllKeys → []`)를 쓴다.

```js
test('one answer among 2,000 cards writes the card, its operation and the account only', async () => {
  // before: 카드 2,000장이 저장된 상태. after: c7의 memory, outbox['cards:c7'], revision, preferences만 새 객체
  db.log.length = 0;
  await storage.save('a', before, after);
  assert.deepEqual(db.log.map(([sql]) => sql.match(/(?:INTO|FROM|UPDATE) (\w+)/)[1]).sort(), ['accounts', 'items', 'outbox']);
  assert.deepEqual((await reopen().load('a')).snapshot, after);
});
```

  더 확인할 것:
  - 폴더·세트·카드·대기열·충돌 보관본·이미지 주소의 추가, 수정, 삭제가 다시 연 저장소에서 `after`와 같다. 게스트와 계정 `a`, `b`는 서로 보이지 않는다.
  - `outbox`의 `run`이 던지면 `save`가 던지고, 다시 읽은 내용은 `before`와 같다. 다음 `save`는 성공한다.
  - `save` 두 개와 `readDraft`를 기다리지 않고 함께 불러도 트랜잭션이 겹치지 않는다(겹치면 `node:sqlite`가 중첩 `BEGIN` 오류를 낸다).
  - `items`의 한 행을 `'{broken'`으로 바꾸면 `load`가 `기기에 저장된 데이터를 읽을 수 없습니다. 저장소를 확인한 뒤 다시 시도해 주세요.`로 거절한다. 깨진 `memory`만 있는 카드는 지금처럼 `memory`만 버리고 읽는다.
  - `PRAGMA user_version`이 2면 `이 자료는 더 새로운 앱에서 저장되었습니다. 앱을 업데이트해 주세요.`로 거절하고 표를 바꾸지 않는다.
  - 첫 `open`이 실패한 뒤 `load`를 다시 부르면 `open`을 다시 시도한다.
  - 폴더는 `createdAt` 순, 같으면 `id` 순이다. 세트와 카드는 `id` 순이다.
  - 임시 저장본: 쓰기, 읽기, 지우기. 저장된 본문에 `data:image/`가 없고 `local-image:`가 있다.
  - `cleanImages`: 카드, 충돌 보관본, 임시 저장본이 각각 하나씩 쓰는 이미지는 남는다. 아무도 쓰지 않는 `image_urls` 행과 25시간 된 파일은 지워지고 돌려준 값에도 없다. 임시 저장본 하나가 깨져 있으면 아무것도 지우지 않고 받은 `imageNames`를 그대로 돌려준다.
  - `reuseItems`: 필드 순서만 다르거나 `undefined` 필드만 다른 항목은 기존 객체다. `memory`의 숫자 하나가 다르면 새 객체다.
- [ ] **Step 3: 실패를 확인하고 구현한다** — `node --test tests/account-storage.test.cjs`
  - 표는 설계의 `CREATE TABLE` 여섯 개를 그대로 쓰고 `user_version = 1`로 한다. 열 때 `journal_mode = WAL`, `synchronous = FULL`을 실행한다.
  - 표 만들기와 `user_version` 설정은 한 트랜잭션이다. 모든 공개 함수는 저장소 안의 Promise 줄 하나를 거친다.
  - `save`의 비교는 참조(`===`)로 한다. 배열이나 객체 전체가 같은 참조면 건너뛴다. 쓰기는 `INSERT ... ON CONFLICT DO UPDATE`다.
  - 카드 행은 `upgradeStoredCard`를 거쳐 읽는다. `accounts`에 행이 없고 옛 값도 없으면 `emptySnapshot()`을 저장하고 돌려준다.
- [ ] **Step 4: 통과를 확인한다** — 위 명령, `pnpm typecheck`
- [ ] **Step 5: 커밋** — `feat(mobile): store each card in its own SQLite row`

### Task 4: 기존 자료 옮기기와 복구

**Files:**
- Create: `apps/mobile/src/core/legacySnapshot.ts`, `apps/mobile/src/core/legacyRecovery.ts`
- Modify: `apps/mobile/src/core/accountStorage.ts`, `apps/mobile/src/core/store.ts` (`parseSnapshot`을 새 파일에서 import)
- Test: `apps/mobile/tests/legacy-storage.test.cjs`

**Interfaces:**
- Consumes: Task 2의 `externalizeCard`, `ImageFiles`, Task 3의 `Database`, `LegacySource`
- Produces:

```ts
// core/legacySnapshot.ts
export function parseSnapshot(raw: string): Snapshot & { imageCache?: Record<string, string> }; // store.ts에서 그대로 옮긴다
export const readStoredCard: (stored: Card & { deckId?: string }) => Card;                       // store.ts에서 그대로 옮긴다
/** 이미지를 파일로 저장하고 imageCache를 imageNames로 바꾼다. outbox와 revision은 그대로다. */
export function convertSnapshot(old: ReturnType<typeof parseSnapshot>, save: (dataUrl: string) => Promise<string | null>): Promise<Snapshot>;

// core/legacyRecovery.ts — 값이 없으면 null
export function readLargeValue(db: Pick<Database, 'all'>, key: string, chunk?: number): Promise<string | null>;
```

- [ ] **Step 1: 실패하는 테스트를 쓴다.** 옛 자료 하나를 상수로 만든다: 폴더 1개, 세트 2개, 카드 3장(하나는 `data:` 첨부와 본문 이미지, 하나는 `imageCache`가 있는 원격 주소, 하나는 `memory`), 대기열 2개, 충돌 보관본 1개, `today`와 `studyLog`가 있는 설정, 이미지가 든 임시 저장본 1개.

```js
test('an old account moves over whole, and the old value is left as it was', async () => {
  const { snapshot, skippedDrafts } = await storage.load('a');
  assert.equal(skippedDrafts, 0);
  assert.deepEqual(snapshot.outbox, old.outbox);
  assert.equal(snapshot.revision, old.revision);
  assert.deepEqual(snapshot.preferences, old.preferences);
  assert.deepEqual(snapshot.cards.map(card => card.id), ['c1', 'c2', 'c3']);
  assert.equal(snapshot.cards[0].frontImageUrl, `local-image:${name}`);
  assert.equal(snapshot.imageNames[remote], name);
  assert.doesNotMatch(JSON.stringify(snapshot), /data:image/);
  assert.equal((await storage.readDraft(draftKey)).cards[0].frontImageUrl, `local-image:${name}`);
  assert.equal(map.get(accountKey('a')), rawBefore);
});
```

  더 확인할 것:
  - 두 번째 `load`는 옛 값을 읽지 않는다(`legacy.getItem` 호출 0번). 옮긴 뒤 지운 임시 저장본이 되살아나지 않는다.
  - 옛 `decks`/`deckId` 형식도 옮겨진다.
  - 이미지 쓰기, `items` 쓰기, 확인 읽기, 커밋을 각각 `ENOSPC`로 실패시킨다. 매번 `load`가 거절되고 `accounts`에 행이 없으며 옛 값이 그대로다. 실패를 없애고 다시 부르면 끝까지 옮겨진다.
  - 확인 읽기의 내용이 한 카드라도 다르면 되돌린다.
  - 옛 값이 `'{invalid json'`이거나 `getItem`이 던지면 `load`가 거절되고 `accounts`에 행이 없다.
  - 임시 저장본 둘 중 하나의 `getItem`이 던지거나 JSON이 깨졌으면 나머지는 옮기고 `skippedDrafts`는 1이다.
  - 다른 계정의 임시 저장본은 옮기지 않는다(`user:a`와 `user:ab`).
  - 지원하지 않는 `data:` 이미지는 원래 값 그대로 남고 옮기기는 성공한다.
  - `readLargeValue`: `catalystLocalStorage(key, value)` 표에 `'가😀'.repeat(300000)`을 넣고 읽으면 같은 값이고, `all`이 돌려준 문자열은 모두 500,000자(코드 포인트) 이하다. 없는 키는 `null`이다.
- [ ] **Step 2: 실패를 확인하고 구현한다** — `node --test tests/legacy-storage.test.cjs`
  - 파일 저장은 트랜잭션 밖에서 먼저 하고, 행 쓰기와 확인 읽기는 한 트랜잭션에서 한다. 비교는 `reuseItems`가 쓰는 것과 같은 값 비교다.
  - 옛 값의 JSON이나 모양이 잘못되면 지금의 `unreadable` 문구로, 저장 실패는 원래 오류로 던진다.
- [ ] **Step 3: 통과를 확인한다** — 위 명령, `pnpm --filter @flashcards/mobile test`, `pnpm typecheck`
- [ ] **Step 4: 커밋** — `feat(mobile): move saved data into SQLite without touching the old copy`

### Task 5: 스토어, 올리기, 어댑터 연결

**Files:**
- Modify: `apps/mobile/src/core/{types,store}.ts`, `apps/mobile/src/platform/{runtime,cloud}.ts`
- Modify (컴파일만 맞춤): `apps/mobile/src/ui/CardPreview.tsx`(`imageCache` → `imageNames`), `apps/mobile/src/editor/RichText.tsx`(같은 이름 바꾸기, `canonicalHTML` 호출을 빼고 받은 HTML을 그대로 넘김)
- Create: `apps/mobile/src/platform/{database,files,legacyStorage}.ts`
- Test: `apps/mobile/tests/helpers.cjs`, `{store,cloud,editor,set-draft,collection-layout,today-sync}.test.cjs`, `apps/web/tests/syncParity.test.cjs`

**Interfaces:**
- Consumes: Task 2~4 전부
- Produces:

```ts
constructor(storage: AccountStorage, images: ImageFiles, transport: Transport, uuid: () => string)
// FlashcardStore
resolveImage(url: string): string;                       // local-image: 와 imageNames의 주소 → file://, 나머지는 그대로
loadImage(url: string): Promise<string | null>;          // 편집기용. data: 주소. 올린 이미지의 파일이 없으면 원격 주소, 올리지 않은 이미지의 파일이 없으면 null
isLocalImage(url: string): boolean;                      // 올바른 local-image: 이거나 imageNames에 있는 주소
isImage(url: string): boolean;                           // https, data:image/, 올바른 local-image:, images.owns(url)
saveImage(uri: string): Promise<string>;                 // 현재 계정에 저장한 표기. 도중에 계정이 바뀌면 던진다
dismissNotice(): void;
// State에 추가: notice: string | null
// Transport.push의 마지막 인자로 추가: readImage?: (name: string) => Promise<string | null>
```

  `Storage` 타입, `imageCache`, `canonicalHTML`은 없앤다. `displayHTML`은 네이티브 화면용으로 남는다.

- [ ] **Step 1: 테스트 도우미를 바꾼다.** `harness(transport, map)`의 모양은 유지한다.
  - `map`은 이제 옛 AsyncStorage 값이다. 같은 `map`으로 다시 만든 `harness`는 같은 DB와 파일을 쓴다(`WeakMap`). 재시작 테스트가 그대로 통한다.
  - 돌려주는 값: `{ store, storage, images, cloud, map, db, durable }`. `durable(uid)`는 DB에서 읽은 `Snapshot`을 바로(동기) 돌려준다.
  - `JSON.parse(map.get(accountKey(x)))`는 `durable(x)`로, `storage.setItem`을 바꿔치기하던 곳은 `storage.save`·`writeDraft`·`removeDraft`로 바꾼다. 다른 계정이 안 바뀌었는지 보던 문자열 비교는 `deepEqual(durable('b'), before)`로 바꾼다.
  - 저장된 카드의 이미지가 `originalImage`인지 보던 곳은 `local-image:` 표기를, 올리기 콜백의 `original`은 `snapshot.cards[0].frontImageUrl`을 쓴다.
  - `editor.test.cjs`의 왕복 테스트는 `displayHTML`/`canonicalHTML` 대신 `createEditorImages(store.isLocalImage, store.loadImage)`의 `prepare`/`canonical`을 쓰고 나머지 확인은 유지한다.
  - 이 세 가지 밖의 기대값은 바꾸지 않는다. 바꿔야 한다면 동작이 달라진 것이므로 멈추고 원인을 찾는다.
- [ ] **Step 2: 새 동작의 실패하는 테스트를 쓴다.**
  - 카드 2,000장에서 `recordReview` 뒤 `db.log`가 `items` 1, `outbox` 1, `accounts` 1이다.
  - 내용이 같은 내려받기는 `items`에 쓰지 않고 카드 객체도 그대로다. 카드 하나만 다르면 1행만 쓴다.
  - 전송 결과가 계정을 바꾼 뒤 도착하면 `durable('a')`의 대기열만 비고 `durable('b')`와 화면 상태는 그대로다. `a`로 돌아오면 비어 있다.
  - `storage.save`가 실패하면 카드, 대기열, `revision`, `imageNames`가 모두 이전 그대로다. 사진이 든 `saveSet`도 같다.
  - 사진이 든 `saveSet`과 `updateCard`가 파일을 쓰는 동안 계정을 바꾸면 `계정이 변경되었습니다`로 거절되고 `durable('b')`는 그대로다.
  - `data:` 이미지가 없는 `saveSet`은 지금처럼 부른 순서대로 처리된다.
  - 계정 `a`의 키로 `writeDraft`를 부르기 전에 `b`로 바꿔도 `a`에 저장되고, 이미지도 `a`의 폴더에 있다.
  - 오프라인으로 붙인 사진이 올리기 전, 올린 뒤, 재시작 뒤 모두 `resolveImage`로 같은 `file://` 파일을 가리킨다.
  - `cloud.push`: `local-image:`를 `readImage`로 읽어 올리고 Firestore에는 `https:`만 간다. 해시 경로는 지금과 같다. `imageNames`에 같은 파일이 있으면 올리지 않는다. `readImage`가 `null`이면 `카드의 사진 원본을 찾을 수 없습니다`로 거절하고 아무것도 보내지 않으며 대기열이 남는다.
  - 서버에서 받은 카드의 `data:` 이미지를 올린 뒤에도 `imageNames`에 파일 이름이 남는다.
  - `skippedDrafts`가 2면 `state.notice`가 `임시 저장본 2개를 옮기지 못했습니다`이고, 동기화가 시작돼도 남으며 `dismissNotice` 뒤 `null`이다.
  - `cleanImages`가 던져도 `switchUser`는 `ready: true`로 끝난다.
- [ ] **Step 3: 실패를 확인하고 스토어를 바꾼다** — `node --test tests/store.test.cjs tests/cloud.test.cjs`
  - `persist(next, uid)`는 `storage.save(uid, snapshotOf(this.state), next)`가 된다. `recordResults`만 현재 계정이 아니거나 준비되지 않았을 때 `load(uid)`의 결과를 `before`로 쓴다.
  - `saveSet`과 `updateCard`는 `hasDataImages`가 참일 때만 먼저 `externalizeCard`를 기다린다. `session`은 그 전에 잡아 `mutate`에 넘긴다.
  - `switchUser`는 `load` → `cleanImages`(실패하면 `console.warn`) → 상태 반영 순서다.
  - `pullCloud`는 세 종류 모두 `reuseItems`를 거친 뒤 저장하고 상태에 넣는다.
  - `readDraft`도 `serial`을 거친다. `parseSnapshot`은 스토어에서 더 쓰지 않는다.
- [ ] **Step 4: 어댑터를 만든다.** 로직을 넣지 않고 포트만 잇는다.
  - `database.ts`: `openDatabaseAsync('flashcards.db')`, `transaction`은 `withTransactionAsync`.
  - `files.ts`: `root`는 `Paths.document` 아래 `card-images`. SHA-256은 `expo-crypto`의 `digest`.
  - `legacyStorage.ts`: AsyncStorage를 먼저 읽고, **안드로이드에서 던졌을 때만** 복사본을 만들어 `quick_check`가 `ok`이면 `readLargeValue`를 쓴다. 복사본은 성공과 실패 모두에서 지운다. 복구도 실패하면 처음 오류를 던진다. 값이 `null`인 것은 오류가 아니다.
  - `runtime.ts`에서 모두 잇는다.
- [ ] **Step 5: 통과를 확인한다** — `pnpm --filter @flashcards/mobile test`, `pnpm --filter @flashcards/web test`, `pnpm typecheck`, `pnpm --filter @flashcards/mobile export:check`. `grep -rn "imageCache\|canonicalHTML" apps/mobile/src`에는 `legacySnapshot.ts`만 나온다.
- [ ] **Step 6: 커밋** — `feat(mobile): save only what changed and upload images from files`

### Task 6: 편집기와 화면

**Files:**
- Modify: `apps/mobile/src/editor/RichText.tsx`, `apps/mobile/src/ui/kit/images.tsx`, `apps/mobile/src/ui/CardPreview.tsx`, `apps/mobile/src/platform/images.ts`, `apps/mobile/src/app/App.tsx`
- Test: `apps/mobile/tests/rich-text.test.cjs`

**Interfaces:**
- Consumes: Task 2의 `createEditorImages`, Task 5의 `isLocalImage`, `loadImage`, `isImage`, `saveImage`, `notice`, `dismissNotice`
- Produces: 없음 (화면의 마지막 연결)

- [ ] **Step 1: `RichText`의 실패하는 테스트를 쓴다.** `set-draft.test.cjs`처럼 esbuild로 묶고 `react-native`, `react-native-webview`, `../platform/runtime`을 가짜로 넣는다. 가짜 WebView는 `injectJavaScript`를 기록하고 `onMessage`를 부를 수 있다.
  - 이미지를 읽는 동안 `init`을 보내지 않고 로딩 표시가 있다. 다 읽으면 `init`이 한 번 간다.
  - `init`을 읽는 동안 `html` 속성이 B로 바뀌면 편집기의 마지막 내용은 B다.
  - A(이미지를 읽는 중)에서 B로 바뀌면 늦게 끝난 A의 `set`은 보내지 않는다.
  - 새 내용의 `set`을 기다리는 동안 온 `change`는 `onChange`로 넘기지 않는다. 이때 부른 `getHTML()`은 `set`이 간 다음에 `get`을 보내고 새 내용을 돌려준다.
  - 원본이 없으면 `editable`일 때만 `사진 원본을 찾을 수 없어 뺐습니다`를 한 번 알리고 편집기는 열린다. 읽기 실패면 지금의 실패 화면이 나오고 `getHTML()`은 거절된다.
  - `insertImage('local-image:…')`는 `data:`로 바꿔 보내고, 이어서 온 `change`는 `local-image:`로 되돌려 넘긴다.
  - 올리기가 끝나 `imageNames`만 바뀌어도 편집 중인 WebView에는 다시 보내지 않는다.
- [ ] **Step 2: 실패를 확인하고 구현한다** — `node --test tests/rich-text.test.cjs`
  - 진행 중인 준비를 `useRef`에 Promise와 순번으로 둔다. `getHTML`의 3초 제한은 `get`을 보낸 뒤부터 센다.
- [ ] **Step 3: 나머지 화면을 잇는다.**
  - `ImageProvider`의 검사는 `store.isImage(value)`로 바꾼다. `CardPreview`는 `file://` 주소를 그대로 넘긴다.
  - `chooseImage`는 `base64` 없이 저장한 JPEG의 크기를 확인하고(375,000바이트 초과면 지금의 `이미지가 너무 큽니다…` 문구) `store.saveImage(uri)`의 결과를 돌려준다. 계정 확인은 그대로 둔다.
  - `App.tsx`는 `state.notice`가 생기면 `showDialog('알림', notice)`를 한 번 띄우고 `dismissNotice()`를 부른다.
- [ ] **Step 4: 통과를 확인한다** — `pnpm --filter @flashcards/mobile test`, `pnpm typecheck`, `pnpm --filter @flashcards/mobile export:check`
- [ ] **Step 5: 에뮬레이터에서 확인한다.** 사진 첨부, 본문에 사진 넣기, 세트 저장, 학습 화면·퀴즈·미리보기·확대, 카드를 빠르게 넘기며 편집, 비행기 모드에서 다시 열기.
- [ ] **Step 6: 커밋** — `feat(mobile): show stored image files in the editor and previews`

### Task 7: 문서와 전체 확인

**Files:**
- Modify: `apps/mobile/README.md` ("웹 기능 대응"의 오프라인 저장 행, "저장 및 동기화")

- [ ] **Step 1: README를 고친다.** 저장 위치(SQLite와 이미지 파일), 카드와 대기열의 한 트랜잭션, 옛 자료 옮기기, 이전 APK로 되돌리지 않는 이유, 이미지 정리 규칙.
- [ ] **Step 2: 전체를 돌린다** — `pnpm typecheck`, `pnpm --filter @flashcards/mobile test`, `pnpm --filter @flashcards/web test`, `pnpm --filter @flashcards/mobile export:check`, `pnpm build:web`. 모두 통과하고 테스트 수가 249개와 307개보다 줄지 않는다.
- [ ] **Step 3:** 설계의 "실패 조건" 넷을 테스트 이름과 하나씩 맞춘다. 맞는 테스트가 없으면 더한다.
- [ ] **Step 4: 에뮬레이터에서 덮어 설치를 확인한다.** 이 작업 전 커밋의 앱으로 게스트 자료를 만든다(카드 100장 이상, 사진 6장 이상으로 2MB 초과, 임시 저장본 1개). 카드 수와 대기 중인 변경 수를 적고 새 빌드를 덮어 설치한다.
  - 카드 수, 변경 수, 임시 저장본이 같다. 비행기 모드에서 사진이 보인다.
  - 답을 저장한 직후 `~/Library/Android/sdk/platform-tools/adb shell am force-stop com.flashcards.app`을 실행하고 다시 열어도 답이 남는다.
- [ ] **Step 5: 커밋** — `docs(mobile): describe the SQLite and image file storage`
- [ ] **Step 6: 사용자에게 넘긴다.** 실제 휴대폰에는 사용자가 요청할 때만 설치한다. 설치 전에 동기화가 끝난 상태인지 확인하도록 알린다. 옛 AsyncStorage 값 삭제는 휴대폰에서 문제없음을 확인한 뒤의 다음 배포로 남긴다.
