import type { QuizMode } from './quiz.ts';
import type { TodayBundleKind } from './today.ts';

// UI 뷰 모드
export type ViewMode =
  | { type: 'dashboard' }
  | { type: 'all-folders' }
  | { type: 'all-sets' }
  | { type: 'folder'; folderId: string }
  | { type: 'set'; setId: string; focusCardId?: string }
  | { type: 'edit-set'; setId?: string; folderId?: string; focusCardId?: string } // setId가 없으면 신규 생성
  | { type: 'study'; setId: string; notRememberedOnly?: boolean; shuffle?: boolean }
  | { type: 'quiz'; setId: string; mode?: QuizMode }
  | { type: 'folder-quiz'; folderId: string; mode: QuizMode; oftenWrong?: boolean } // oftenWrong: 자주 틀리는 카드만 4지선다로
  | { type: 'today-quiz'; group: string; bundle: TodayBundleKind };
