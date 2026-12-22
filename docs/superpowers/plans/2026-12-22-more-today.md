# 폴더별 오늘 학습 구현 계획

**목표:** 오늘의 복습과 새 카드를 폴더별로 나누고, 폴더마다 하루 장수를 정하고, 20장씩 더 풀 수 있게 한다.

**설계:** [2026-12-22-more-today-design.md](../specs/2026-12-22-more-today-design.md)

**구조:** 고르기와 문구는 `packages/types`의 순수 함수에 두고 웹과 모바일이 함께 쓴다. 오늘 목록은 `{ day, sprintExam?, folders: { [폴더 id 또는 'none']: { newPerDay, reviewPerDay, bundles, done } } }`로 기기에 저장한다.

## 작업

- [x] **1. 공용 규칙** (`today.ts`, `todayRows.ts`, `examPlan.ts`, `views.ts`): `todayGroups`, `refreshTodayPicks`, `drawMore`, `startTodaySession`, `todayFolders`, `examLine`. 새 카드 줄이기와 약점 묶음 제거. 테스트: `today.test.cjs`, `examPlan.test.cjs`, `sharedLogic.test.cjs`
- [x] **2. 폴더 설정 저장** (`models.ts`, `cloudSync.ts`, 웹 `folderSlice.ts`, 모바일 `store.ts`): `dailyNew`, `dailyReview`. 테스트: 서버에 저장·읽기, 잘못된 값 무시, 설정이 없는 폴더를 저장해도 서버 값을 지우지 않음
- [x] **3. 웹 화면**: `useTodayPicks`, `TodayBundles`, `ExamNotice`, `TodaySession`, `FolderModal`, `/today/:group/:bundle/quiz`
- [x] **4. 모바일 화면**: 같은 화면과 `FolderForm`
- [ ] **5. 확인**: 형 검사, 웹·모바일 전체 테스트, 웹 빌드, 실제 화면 (남은 것: 모바일 실제 화면. Xcode가 없어 시뮬레이터로 보지 못함)

## 특히 볼 것

- 자정이 지난 화면에서 더 풀기를 누를 때
- 뽑힌 카드가 같은 날 다른 폴더로 옮겨질 때
- 폴더가 삭제되거나 보관됐다가 돌아올 때
- 설정을 0장으로 바꾸거나 이미 시작한 뒤 바꿀 때
- 브라우저 저장 공간이 없어 더 풀기를 저장하지 못할 때
