# 자주 틀리는 카드 퀴즈 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 폴더 화면에서 여러 번 잊은 카드만 4지선다로 푼다.
**Architecture:** 카드를 고르는 규칙은 `packages/types`에 두고, 두 앱의 `folder-quiz` 경로에 `oftenWrong`을 더해 기존 `useQuizSource`의 `onlyIds`로 넘긴다.
**Tech Stack:** TypeScript, React, React Native, node:test
**Spec:** docs/superpowers/specs/2026-12-27-often-wrong-quiz-design.md

## Global Constraints

- 2번 이상 잊음, 안정도 21일 미만, 최대 20장. 저장 형식은 바꾸지 않는다.

## Review Focus

- 답한 뒤 카드가 조건에서 벗어나도 이번 목록과 다시 풀기는 그대로여야 한다 (Task 2, 3).
- 조건에 맞는 카드가 없는 주소를 새로고침하면 까닭을 알려야 한다 (Task 2).
- 앞면이 모두 같은 폴더에서는 버튼이 없어야 한다 (Task 2, 3).

### Task 1: 고르는 규칙

**Files:** Create `packages/types/src/oftenWrong.ts`; Modify `packages/types/src/index.ts`; Test `apps/web/tests/oftenWrong.test.cjs`
**Interfaces:** Produces `oftenWrongIds(cards: (MemoryCard & Pick<Card, 'id'>)[], now: number): string[]`

- [ ] 잊은 횟수, 안정도 경계, 정렬, 20장 제한 테스트를 쓰고 실패를 확인한다.
- [ ] 구현하고 `pnpm --filter @flashcards/web test`가 통과하는지 본다.

### Task 2: 웹

**Files:** Modify `packages/types/src/views.ts`, `apps/web/src/{routing.ts,App.tsx,hooks/useQuizSource.ts}`, `components/folder/FolderDetailView.tsx`, `components/study/{QuizView,QuizQuestionCard}.tsx`; Test `apps/web/tests/{routing,oftenWrong}.test.cjs`
**Interfaces:** `ViewMode`의 `folder-quiz`에 `oftenWrong?: true`; 주소는 `?cards=often-wrong`; `useQuizSource(setId, today, folderId, oftenWrong)`

- [ ] 주소 왕복, 고정된 목록 테스트를 쓰고 실패를 확인한 뒤 구현한다.
- [ ] 브라우저에서 버튼, 표시, 결과, 새로고침을 확인한다.

### Task 3: 모바일

**Files:** Modify `apps/mobile/src/app/App.tsx`, `apps/mobile/src/ui/{useQuizSource.ts,StudyFolder,Quiz,QuizQuestionCard}`; Test `apps/mobile/tests/folder-study.test.cjs`
**Interfaces:** 웹과 같은 `oftenWrong` 경로 값

- [ ] 버튼 숨김·이동, 고른 카드만 묻기, 고정된 목록 테스트를 쓰고 실패를 확인한 뒤 구현한다.
- [ ] `pnpm typecheck`와 두 앱의 전체 테스트를 돌린다.
