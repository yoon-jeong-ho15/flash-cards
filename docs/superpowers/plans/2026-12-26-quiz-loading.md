# 모바일 테스트 로딩 화면 구현 계획

> **For agentic workers:** superpowers:executing-plans로 이 세션에서 순서대로 구현한다.

**목표:** 문제를 나눠 만들고, 그동안 진행률과 닫기가 되는 로딩 화면을 보여 준다.

**설계:** [2026-12-26-quiz-loading-design.md](../specs/2026-12-26-quiz-loading-design.md)

**구조:** 문제 만드는 함수를 제너레이터로 바꾸고, 지금의 `buildQuiz`·`buildListQuiz`는 그것을 끝까지 돌리는 함수로 남긴다(웹은 이것을 계속 쓴다). 모바일의 `useQuizSession`은 정해진 시간만큼만 돌리고 화면에 차례를 넘기기를 되풀이한다.

## 공통 조건

- 한 조각 100ms, 진행률 갱신 200ms
- 웹 코드(`apps/web/src`)는 바꾸지 않는다
- 새 의존성을 넣지 않는다

## 작업

- [x] **1. 나눠 만들기** (`packages/types/src/quiz.ts`, `packages/shared/src/quizKinds.ts`, `quizSession.ts`)
  - `interface QuizBuildProgress { made: number; total: number }`
  - `buildQuizSteps(...)`, `buildListQuizSteps(...)`: `Generator<QuizBuildProgress, Q[]>`, 인자는 기존 함수와 같다
  - `QuizKind.buildSteps(cards, onlyIds)`, `quizSessionOf(asked, round)`
  - 테스트(`apps/web/tests/quiz.test.cjs`, `listQuiz.test.cjs`): 같은 난수면 두 방식의 결과가 같다. `made`는 줄지 않고 마지막에 `total`이 된다. 항목 고르기의 `total`은 항목이 있는 카드만 센다
- [x] **2. 조각 실행** (`apps/mobile/src/core/slices.ts`)
  - `runFor<P, R>(steps: Iterator<P, R>, ms: number, now?: () => number): IteratorResult<P, R>`
  - 테스트(`tests/slices.test.cjs`): 시간이 다 되면 멈추고 이어서 돌리면 끝난다. 시간이 0이어도 한 걸음은 나아간다
- [x] **3. 로딩 화면** (`QuizLoading.tsx`, `QuizBar.tsx`, `useReduceMotion.ts`)
  - `QuizBar({ label, value, fraction, onExit, children })`를 `QuizHeader`에서 떼어 함께 쓴다
  - `QuizLoading({ progress, onExit })`
- [x] **4. 연결** (`useQuizSession.ts`, `QuizScreen.tsx`)
  - `useQuizSession`이 `preparing: QuizBuildProgress | undefined`를 돌려준다
  - 테스트(`tests/folder-study.test.cjs`): 아래 "특히 볼 것" 전부
- [x] **5. 확인**: 형 검사, 웹·모바일 전체 테스트, 실제 카드 백업으로 전후 문제 비교, 실제 화면

## 특히 볼 것

- 만드는 중에 닫으면 남은 계산이 멈춘다
- 만드는 중에 카드가 지워지면 그 문제만 빠지고 시작한다
- 만드는 중에 폴더나 세트가 지워지면 안내가 나온다
- 만들다 오류가 나면 앱이 꺼지지 않고 화면의 오류 안내로 간다
- 결과 화면에서 다시 풀 때도 로딩 화면이 나오고, 완료 처리는 한 번만 된다
