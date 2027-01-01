# 모바일 기기 저장소 설계: 카드는 SQLite, 이미지는 파일

날짜: 2027-01-01 · 범위: 모바일(`apps/mobile`), 공용 이미지 함수 한 곳(`packages/shared/src/imageSync.ts`) · 상태: 승인됨

## 의도

지금 모바일은 계정의 모든 자료(폴더, 세트, 카드, 이미지 원본, 동기화 대기열, 설정)를 AsyncStorage 값 하나에 JSON으로 저장한다. 답 하나를 저장해도 전부 다시 쓰고, 안드로이드에서는 크기 한도에 걸린다.

- 안드로이드 AsyncStorage는 전체 6MB가 기본 한도이고, 값 하나가 약 2MB를 넘으면 쓰기는 되어도 읽지 못할 수 있다. 읽지 못하면 앱이 오류 화면에서 멈춘다.
- 가상 카드 2,000장은 글자만 1.6MB였고, 300KB 이미지 5장을 더하면 3.1MB였다.
- 가짜 서버로 답 10개를 처리했더니 전체 쓰기 20번, 전체 읽기 10번, 모두 27.3MB를 썼다.

카드가 늘고 사진을 붙여도 저장이 막히지 않게 하고, 바뀐 것만 쓰게 한다. (실제 휴대폰의 저장 크기와 시간은 재지 않았다. 위 숫자는 PC에서 가상 자료로 잰 것이다.)

## 사용자가 정한 것

- 이미지 분리와 카드 나눠 저장을 함께 설계한다.
- 카드는 SQLite, 이미지는 파일에 저장한다.
- 이번 단계는 설계만 한다. 코드는 고치지 않는다.

아래의 나머지 결정은 이 문서의 제안이다.

## 목표 / 비목표 / 실패 조건

- 목표
  - 답 하나를 저장할 때 바뀐 카드, 그 대기열 항목, 계정 정보만 쓴다.
  - 저장량이 AsyncStorage의 6MB 한도와 값 하나의 읽기 한도에 걸리지 않는다.
  - 기존 자료, 보내지 않은 변경, 임시 저장본을 잃지 않고 옮긴다.
- 비목표
  - 웹 저장소, Firestore 문서 형식, Storage 경로, 동기화 규칙 변경
  - 바뀐 카드만 내려받기, 화면이 상태 전체를 구독하는 구조 개선
  - 다른 기기에서 붙인 이미지를 미리 받아 두는 기능
  - SQL로 카드 검색·정렬하기. 지금처럼 전부 메모리에 올려 쓴다.
- 실패 조건 (동작해도 실패로 본다)
  - 카드만 저장되고 대기열이 빠지거나, 그 반대가 되는 것
  - 옮기기에 실패했는데 빈 자료로 시작하는 것
  - 아직 올리지 않은 사진 원본이 지워지는 것
  - 기기 안에서만 쓰는 이미지 이름이 Firestore에 올라가는 것

## 접근 방법 (검토한 것과 선택)

1. **SQLite + 이미지 파일 (사용자 선택):** 바뀐 행만 쓰고, 카드와 대기열을 한 트랜잭션으로 묶는다. 네이티브 모듈 추가와 앱 재빌드가 필요하다.
2. **AsyncStorage를 세트별 키로 나누기:** 새 의존성이 없지만 6MB 한도가 남고, 큰 세트 하나가 다시 읽기 한도에 걸릴 수 있다.
3. **이미지만 분리:** 가장 작지만 답마다 전부 다시 쓰는 문제가 남고, 글자만으로도 한도에 가까워진다.

`expo-sqlite/kv-store`(AsyncStorage 대체품)도 쓰지 않는다. 값 하나에 전부 담는 구조가 그대로라 답마다 전부 다시 쓰게 된다.

## 전체 구조

```
화면 ── FlashcardStore (메모리 상태, 직렬 큐, 동기화)
              │
              ├─ AccountStorage ── SQLite  flashcards.db
              │        └─ 옛 AsyncStorage 값 (처음 한 번 읽기만)
              └─ ImageFiles ────── 파일    <문서 폴더>/card-images/<계정>/<해시>.jpg
```

- `FlashcardStore`의 규칙은 그대로다. 기기 저장이 끝난 뒤에만 화면을 바꾸고 서버로 보낸다. 쓰기는 직렬 큐를 거친다.
- `Storage`(`getItem/setItem/removeItem`) 대신 아래 두 인터페이스를 생성자에 넣는다. 테스트에서는 다른 구현을 넣는다.
- 테마 설정(`appearance.ts`)과 Firebase 로그인 정보(`firebase.ts`)는 AsyncStorage에 남긴다.

```ts
interface AccountStorage {
  /** 계정 자료. 옛 형식이면 옮긴 뒤 돌려준다. 읽지 못하면 던진다. */
  load(uid?: string): Promise<Snapshot>;
  /** before와 달라진 것만 한 트랜잭션으로 쓴다. before는 저장된 내용과 같아야 한다. */
  save(uid: string | undefined, before: Snapshot, after: Snapshot): Promise<void>;
  readDraft(uid: string | undefined, key: string): Promise<Draft | null>;
  writeDraft(uid: string | undefined, key: string, draft: Draft): Promise<void>;
  removeDraft(uid: string | undefined, key: string): Promise<void>;
}

interface ImageFiles {
  /** 파일로 저장하고 `local-image:<해시>.<확장자>`를 돌려준다. */
  saveDataUrl(uid: string | undefined, dataUrl: string): Promise<string>;
  saveFile(uid: string | undefined, uri: string): Promise<string>;
  /** 화면에 쓸 file:// 주소. 디스크를 읽지 않는다. */
  uri(uid: string | undefined, name: string): string;
  /** 파일이 없으면 null, 있는데 읽지 못하면 던진다. */
  readDataUrl(uid: string | undefined, name: string): Promise<string | null>;
  /** keep에 없고 24시간이 지난 파일을 지운다. */
  clean(uid: string | undefined, keep: ReadonlySet<string>): Promise<void>;
}
```

## SQLite

### 표

```sql
CREATE TABLE accounts (
  account TEXT PRIMARY KEY,        -- 'guest' 또는 'user:<uid>'
  revision INTEGER NOT NULL,
  preferences TEXT NOT NULL        -- JSON (오늘 목록, 학습 기록 포함)
);
CREATE TABLE items (
  account TEXT NOT NULL,
  kind TEXT NOT NULL,              -- 'folders' | 'sets' | 'cards'
  id TEXT NOT NULL,
  body TEXT NOT NULL,              -- 항목 하나의 JSON
  PRIMARY KEY (account, kind, id)
);
CREATE TABLE outbox (
  account TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL,
  PRIMARY KEY (account, key)
);
CREATE TABLE card_conflicts (
  account TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL,
  PRIMARY KEY (account, id)
);
CREATE TABLE image_urls (          -- 올린 이미지: 원격 주소 → 이 기기의 파일
  account TEXT NOT NULL, url TEXT NOT NULL, name TEXT NOT NULL,
  PRIMARY KEY (account, url)
);
CREATE TABLE drafts (
  account TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL,
  PRIMARY KEY (account, key)
);
```

- 항목을 열로 펼치지 않고 JSON으로 둔다. 조회는 계정 전체를 읽는 것뿐이고, 카드 필드가 늘어도 표를 바꿀 필요가 없다.
- 표 버전은 `PRAGMA user_version`으로 관리한다. 앱이 아는 것보다 높은 버전이면 열지 않고 오류를 보여준다.
- 카드를 읽을 때는 지금의 `readStoredCard`(기억값 검사 포함)를 그대로 거친다. JSON이 깨진 행이 하나라도 있으면 지금처럼 전체 읽기를 실패로 처리한다. 일부만 읽고 시작하면 빠진 카드가 삭제로 오해될 수 있다.
- 항목의 배열 순서는 저장하지 않는다. 세트와 카드 목록은 화면에서 `sortSets`, `sortCards`로 정렬하므로 `id` 순으로 읽는다. 폴더 선택 창과 검색은 폴더를 저장된 순서로 보여주므로, 폴더는 만든 시각 순(같으면 `id` 순)으로 읽는다. 게스트에게는 지금과 같은 순서다. 로그인 계정은 지금도 내려받을 때마다 서버 순서로 바뀐다.

### 쓰기

- `save`는 `before`와 `after`를 비교해 **객체 참조가 달라진 항목**만 쓴다. 스토어가 바뀐 항목만 새 객체로 만들기 때문에 가능하다. `after`에 없는 항목은 지운다. 대기열, 충돌 보관본, 이미지 주소도 같은 방식이다.
- `revision`과 설정은 `accounts`의 한 행이며, 둘 중 하나가 바뀌면 쓴다.
- 앱 전체가 연결 하나를 쓰고, `AccountStorage` 안에서 모든 읽기와 쓰기를 한 줄로 세운다. `withTransactionAsync`는 실행 중에 들어온 다른 쿼리까지 트랜잭션에 포함하기 때문이다. 지금 큐 밖에서 실행되는 `readDraft`도 이 줄에 선다.
- `journal_mode = WAL`, `synchronous = FULL`로 연다. 저장이 끝났다고 알린 답은 전원이 꺼져도 남아야 한다.

### 스토어에서 바뀌는 곳

| 지금 | 바꾼 뒤 |
|---|---|
| `persist(snapshot)`이 전체를 씀 | `save(uid, before, after)`. `before`는 큐 안에서 읽은 현재 상태 |
| `recordResults`가 매번 전체를 다시 읽음 | 그 계정이 현재 계정이고 준비된 상태면 메모리 상태를 `before`로 쓴다. 아니면 `load(uid)`로 읽어 그 계정에만 저장한다 |
| `pullCloud`가 모든 카드를 새 객체로 바꿈 | 내용이 같은 항목은 기존 객체를 다시 쓴다. 바뀐 항목만 기록되고, 없으면 `items` 쓰기는 0번이다 |
| `imageCache: 원격 주소 → base64` | `imageNames: 원격 주소 → 파일 이름` |

`pullCloud`의 내용 비교는 값이 `undefined`인 필드를 없는 것으로 보고, 필드 순서는 무시한다.

메모리 상태를 `before`로 믿을 수 있는 것은 모든 변경이 "저장 → 상태 반영" 순서로 큐 안에서 일어나기 때문이다. 저장이 실패하면 상태도 바뀌지 않는다.

## 이미지

### 이름과 위치

- 파일 이름은 이미지 바이트의 SHA-256과 확장자다. 지금 Storage에 올릴 때 쓰는 해시와 같아서, 같은 사진은 한 번만 저장되고 원격 경로도 바뀌지 않는다.
- 아직 올리지 않은 사진은 카드 안에 base64 대신 `local-image:<해시>.<확장자>`로 적는다. 첨부 필드와 본문 `<img src>` 모두 같다. 올리고 나면 지금처럼 원격 주소로 바뀌고, `image_urls`에 주소와 파일 이름을 남긴다.
- DB에는 파일 이름만 저장한다. iOS는 앱을 업데이트하면 문서 폴더의 절대 경로가 바뀔 수 있다.
- 이름은 `^[0-9a-f]{64}\.(png|jpg|gif|webp)$`만 받는다. 카드 내용에 적힌 값으로 다른 경로를 읽지 못하게 한다.
- 계정 폴더 이름은 `guest` 또는 `user-<uid>`다. uid에서 `[A-Za-z0-9-]` 밖의 UTF-16 단위는 `_`와 4자리 소문자 16진수 코드로 바꾼다(`_`도 바꾼다). `file://` 주소를 읽는 쪽은 `%XX`를 풀기 때문에 `%`를 쓰지 않는다.

### 저장 순서

1. 임시 이름으로 파일을 쓰고, 다 쓰면 최종 이름으로 옮긴다. 같은 이름이 이미 있으면 그것을 쓴다.
2. 그다음 DB에 카드를 저장한다.

중간에 앱이 꺼지면 아무도 쓰지 않는 파일만 남고, 정리할 때 지워진다. 파일 없는 카드는 생기지 않는다.

사진 고르기(`chooseImage`)는 압축된 파일을 `saveFile`로 옮기고 `local-image:`를 돌려준다. 크기 제한은 지금과 같게 한다(base64 500,000자 = 375,000바이트).

편집기에 붙여 넣은 이미지처럼 base64가 들어오는 길이 남아 있다. 그래서 `saveSet`, `updateCard`, `writeDraft`는 저장 전에 카드의 base64를 파일로 바꾼다. 이 변환은 비동기이므로 `mutate`에 들어가기 전에 하고, 계정 확인용 `session`은 변환을 시작하기 전에 잡는다. 서버에서 받은 카드에 base64가 있으면 고치지 않고 그대로 둔다. 카드 하나는 Firestore 문서 한도(1MB) 안이라 한 행에 담긴다.

### 보여주기

- **네이티브 화면** (`Attachment`, 확대 화면, `CardPreview`): `resolveImage`가 `local-image:`와 `image_urls`에 있는 원격 주소를 `file://` 주소로 바꾼다. 지금처럼 동기 함수다. 확대 화면은 `https`와 `data:`만 열므로, `local-image:`와 앱 이미지 폴더 안의 `file://`도 열게 한다.
- **편집기 WebView**: 보안 설정과 CSP는 바꾸지 않는다. `https`와 `data:`만 표시할 수 있으므로 HTML을 보내기 직전에 파일을 읽어 `data:`로 바꾼다.
  - `RichText`가 보낸 `data:` → 원래 이름의 대응표를 직접 갖고, 편집 결과를 받을 때 되돌린다. 스토어의 `canonicalHTML`은 없앤다.
  - `init`은 이미지를 다 읽은 뒤에 보낸다. 그때까지 지금의 로딩 표시를 유지한다. 먼저 보내면 이미지가 빠진 내용이 저장될 수 있다.
  - 읽는 동안 내용이 바뀌면 순번을 비교해 늦게 온 결과를 버린다.
  - `insertImage`도 `local-image:`를 받아 같은 방식으로 바꿔 보낸다.

### 파일을 못 읽을 때

| 상황 | 처리 |
|---|---|
| 올린 이미지의 파일이 없음 | 원격 주소로 보여준다. 오프라인이면 보이지 않는다 |
| 올리지 않은 이미지의 파일이 없음 | 편집기는 그 이미지를 빼고 열고 `사진 원본을 찾을 수 없어 뺐습니다`라고 알린다. 저장하면 카드에서도 빠져 동기화가 풀린다 |
| 파일은 있는데 읽기 실패 | 편집기를 열지 않고 지금의 실패 화면을 보여준다. 내용은 바꾸지 않는다 |
| 올리는 중 파일이 없음 | 동기화 오류로 `카드의 사진 원본을 찾을 수 없습니다`를 보여주고 대기열은 남긴다 |

### 올리기

- 공용 `cardDataImages`가 `data:`와 함께 `local-image:`도 "아직 올리지 않은 이미지"로 찾게 한다. 공용 동기화 코드는 보내기 직전에 이 함수로 남은 이미지를 검사하므로, 기기용 이름이 Firestore로 나가는 것을 같은 곳에서 막는다. 웹에는 `local-image:`가 없어 동작이 같다.
- `cloud.ts`는 `local-image:`면 파일을 읽어 올린다. `image_urls`에 같은 파일 이름이 있으면 다시 올리지 않고 그 주소를 쓴다.
- `storeUploadedImage`는 카드의 주소 교체와 `image_urls` 추가를 한 트랜잭션으로 저장한다.

### 정리

지금은 `imageCache`를 지우는 코드가 없어 계속 쌓인다. 계정을 불러온 뒤 한 번만 정리한다.

1. 카드, 충돌 보관본, 임시 저장본에서 쓰는 이미지 주소와 이름을 모은다.
2. 어디에도 없는 `image_urls` 행을 지운다.
3. 남은 행과 카드·보관본·임시 저장본이 가리키지 않는 파일 중 24시간이 지난 것을 지운다. 편집기에서 방금 고르고 아직 저장하지 않은 사진을 지키기 위한 시간이다.

임시 저장본을 하나라도 읽지 못하면 이번 정리는 건너뛴다. 정리가 실패해도 앱 사용은 막지 않고 다음에 다시 한다.

## 기존 자료 옮기기

계정을 불러올 때 그 계정만 옮긴다. `accounts`에 행이 있으면 이미 옮긴 것이다.

1. AsyncStorage에서 `flashcards_mobile_v2:...` 값을 읽는다. 값이 없으면 새 계정이다.
2. 지금의 `parseSnapshot`으로 읽는다. 옛 `decks` 형식도 여기서 바뀐다.
3. `imageCache`와 카드·충돌 보관본 안의 base64를 파일로 저장하고 이름으로 바꾼다. 대기열은 그대로 둔다. 표기만 바뀐 것이라 새 변경으로 세지 않는다.
4. 그 계정의 임시 저장본(`<계정 키>:draft:...`)도 같은 방식으로 바꾼다.
5. 한 트랜잭션에서 모두 넣고, 다시 읽어 넣은 내용과 같은지 비교한다. 다르면 되돌린다. `accounts` 행도 이 트랜잭션에서 넣는다.
6. 커밋한 뒤에만 화면을 연다.

중간에 꺼지거나 실패하면 `accounts` 행이 없으므로 다음에 처음부터 다시 한다. 파일은 해시 이름이라 다시 써도 중복되지 않는다.

**옛 값은 이번 배포에서 지우지 않는다.** 문제가 있을 때 되살릴 원본이다. 더 쓰지 않으므로 커지지 않는다. 지우는 것은 새 저장소가 실제 휴대폰에서 문제없이 쓰인 것을 확인한 다음 배포에서 한다.

### 값이 너무 커서 읽지 못할 때 (안드로이드)

AsyncStorage가 "없음"이 아니라 오류를 돌려주면 다음을 시도한다.

1. AsyncStorage의 DB 파일(`databases/RKStorage`)과 함께 있는 `-wal`, `-journal` 파일을 캐시 폴더로 복사한다. 사용 중인 원본을 두 SQLite 라이브러리로 동시에 열지 않기 위해서다.
2. 복사본을 `expo-sqlite`로 열어 `PRAGMA quick_check`를 확인한다.
3. `catalystLocalStorage` 표에서 그 키의 값을 `substr`로 500,000자씩 나눠 읽어 합친다. 한 번에 읽는 행이 작아 읽기 한도에 걸리지 않는다.
4. 위의 2단계부터 이어서 옮기고 복사본을 지운다.

이것도 실패하면 지금처럼 오류 화면에 머물고 옛 값은 그대로 둔다. 빈 자료로 시작하지 않는다. 임시 저장본만 읽지 못하면 그것만 건너뛰고 옛 값을 남긴다. 이때 그 세트의 편집기는 임시 저장본이 없는 것처럼 열리므로, 옮긴 뒤 `임시 저장본 1개를 옮기지 못했습니다`라고 한 번 알린다.

### 이전 버전으로 되돌리기

이전 버전 앱은 옮기기 전의 옛 값을 읽는다. 그 뒤의 변경은 보이지 않고, 옛 대기열을 다시 보낼 수 있다. 배포한 뒤에는 이전 APK를 다시 설치하지 않고, 문제가 생기면 고친 새 버전을 낸다.

## 의존성과 빌드

- `expo-sqlite` ~58.0.15와 `expo-file-system` ~58.0.13을 직접 의존성으로 추가한다. 둘 다 설치된 Expo SDK 58이 지정한 버전이다.
- 네이티브 모듈이 늘어 개발 앱과 배포 APK를 다시 빌드해야 한다. `expo-sqlite`는 문서상 Expo Go에도 들어 있다. `expo-file-system`까지 Expo Go에서 되는지는 구현 전에 실행해 확인한다.
- 안드로이드 자동 백업은 앱당 25MB까지다. 이미지 파일이 많아지면 백업되지 않을 수 있다. 로그인 계정은 서버에 자료가 있고, 게스트 자료만 영향을 받는다. 이번에는 백업 설정을 바꾸지 않는다.

## 구현 전에 기기에서 확인할 것

결과에 따라 설계가 달라지는 것만 적는다. 버릴 시험 코드로 확인한다.

1. 안드로이드에서 3MB 값을 AsyncStorage에 쓰고 읽어, 정말 오류가 나는지와 어떤 오류인지 본다.
2. 위의 복사 → `substr` 읽기로 그 값을 온전히 되살릴 수 있는지 본다. 파일 라이브러리 코드상 앱 자신의 폴더는 읽을 수 있지만 실행해 보지는 않았다. 안 되면 이 부분만 작은 네이티브 코드로 바꾼다.
3. 카드 2,000장에서 앱을 여는 시간과 답 하나를 저장하는 시간을 지금 방식과 비교한다.
4. Expo Go에서 두 라이브러리가 모두 실행되는지 본다.

### 확인 결과 (2027-01-01)

Android 17(API 37) 에뮬레이터의 개발 빌드에서 쟀다. 실제 휴대폰에서는 재지 않았다. `expo-sqlite` 58.0.20, `expo-file-system` 58.0.13이 설치되었다.

1. **오류가 난다.** 3,000,008바이트(한글·이모지 섞임, 1,200,000 코드 포인트) 값은 `setItem`이 성공하고 `getItem`이 `Row too big to fit into CursorWindow requiredPos=0, totalRows=1`로 실패했다. 2,750,008바이트도 같았다.
2. **온전히 되살렸다.** `RKStorage`(3,022,848바이트)와 `RKStorage-journal`(0바이트)을 캐시로 복사했다. `-wal`은 없었다. 복사본의 `PRAGMA quick_check`는 `ok`였고, `substr` 500,000자씩 3번(47ms) 읽어 합친 값이 원래 값과 같았다. `substr`는 코드 포인트를 세므로 이모지가 있으면 조각의 JavaScript 길이는 500,000보다 크다(550,001). 네이티브 코드는 필요 없다.
3. **답 저장은 새 방식이 빠르고, 읽기는 새 방식이 느렸다.** 카드 2,000장(장당 JSON 800자, 전체 1,730,552바이트), 예비 실행 뒤의 중앙값을 두 번 잰 것이다.

   | 작업 | 지금 방식 | 새 방식 |
   |---|---|---|
   | 답 하나 저장 (20번) | `JSON.stringify` + `setItem` 17.3 / 16.1ms | 행 3개 트랜잭션(`WAL`, `synchronous = FULL`) 1.4 / 1.3ms |
   | 전체 읽기 (10번) | `getItem` + `JSON.parse` 14.0 / 10.6ms | 2,000행 읽기 + `JSON.parse` 20.2 / 20.2ms |

   처음 옮길 때의 2,000행 넣기는 216 / 156ms였다. 읽기는 앱을 열 때 한 번이고 차이는 10ms 안팎이다. 다만 이 전체 읽기에는 DB를 여는 시간과 `readStoredCard` 검사가 들어 있지 않다.
4. **Expo Go에서는 확인하지 못했다.** 에뮬레이터에 Expo Go가 없어 내려받아 설치해야 하는데, 이번에는 내려받지 않았다. 개발 빌드에서는 두 라이브러리의 열기·쓰기·읽기가 모두 되었다.

## 테스트

- SQL은 가짜로 흉내 내지 않는다. `AccountStorage`는 `exec/run/all/transaction`만 있는 얇은 DB 인터페이스를 쓰고, 앱에서는 `expo-sqlite`, 테스트에서는 Node의 `node:sqlite`를 연결한다.
- 기존 테스트의 시작 자료(`Map`에 넣은 옛 v2 값)는 그대로 둔다. 모든 테스트가 옮기기 과정을 거치게 된다. 저장 결과를 `JSON.parse(map.get(...))`로 보던 곳은 `durable(uid)` 도우미로 바꾼다. 웹의 `syncParity.test.cjs`도 모바일 스토어를 쓰므로 같이 바꾼다.

새로 확인할 것:

| 영역 | 확인 |
|---|---|
| 쓰기 | 카드 2,000장에서 답 하나가 `items` 1행, `outbox` 1행, `accounts` 1행만 쓴다 |
| 쓰기 | 바뀐 것이 없는 내려받기는 `items`를 쓰지 않는다 |
| 함께 저장 | 트랜잭션 중간에 실패하면 카드, 대기열, 화면 상태가 모두 이전 그대로다 |
| 계정 | 계정을 바꾼 뒤 도착한 전송 결과가 원래 계정에만 저장된다 |
| 옮기기 | 카드, 대기열, 충돌 보관본, 설정, 임시 저장본, 이미지가 모두 같다. 대기열이 늘지 않는다 |
| 옮기기 | 각 단계에서 실패시킨 뒤 다시 열면 끝까지 옮겨진다. 옛 값은 바뀌지 않는다 |
| 옮기기 | 읽을 수 없는 옛 값은 오류로 남고 빈 계정을 만들지 않는다 |
| 이미지 | 올리기 전, 올린 뒤, 재시작한 뒤에도 오프라인에서 보인다 |
| 이미지 | `local-image:`가 남은 카드는 서버로 보내지 않는다 |
| 이미지 | 편집기를 열고 닫아도 카드의 이미지 주소가 바뀌지 않는다 |
| 정리 | 카드, 보관본, 임시 저장본이 쓰는 파일과 24시간이 안 된 파일은 남는다 |

마지막으로 실제 안드로이드 휴대폰에서 지금 버전의 자료가 있는 상태로 새 APK를 덮어 설치해 확인한다. 카드 수와 대기 중인 변경 수가 같고, 비행기 모드에서 첨부한 사진이 보이고, 답을 저장한 직후 앱을 강제 종료해도 답이 남아야 한다.

## 구현 순서

중간 형식을 사용자의 기기에 남기지 않도록 2~5를 한 번에 배포한다.

1. 기기 확인(위의 네 가지)
2. `ImageFiles`와 공용 `cardDataImages`
3. `AccountStorage`, 옮기기, 복구 읽기
4. 스토어 연결, 임시 저장본, 정리
5. 편집기·미리보기·확대 화면·올리기 연결, README의 저장 설명 수정
6. 다음 배포에서 옛 AsyncStorage 값 삭제

## 구현자에게 맡기는 것

파일 나누기와 이름, SQL 문 준비 방식, 오류 문구의 세부 표현. 위 인터페이스의 모양은 같은 보장을 지키면 바꿔도 된다.
