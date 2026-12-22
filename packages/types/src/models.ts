// 사용자 프로필 모델
export interface UserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

/** FSRS memory state of one card. Stored as the Firestore field `memory` with exactly these keys. */
export interface CardMemory {
  stability: number;   // days; >0
  difficulty: number;  // 1-10
  due: number;         // ms
  lastReview: number;  // ms
  reps: number;        // integer >= 0
  lapses: number;      // integer >= 0
}

// 카드 모델
export interface Card {
  id: string;
  setId: string;
  userId?: string;
  order?: number;             // 정렬 순서 (0부터 시작하는 인덱스)
  termRichText: string;       // 앞면 (Tiptap HTML 또는 텍스트)
  definitionRichText: string; // 뒷면 (Tiptap HTML 또는 텍스트)
  frontImageUrl?: string;     // 앞면 첨부 이미지 (URL 또는 Base64)
  backImageUrl?: string;      // 뒷면 첨부 이미지 (URL 또는 Base64)
  imageUrl?: string;          // 기존 첨부 이미지 (하위 호환용 뒷면 이미지)
  familiarity?: number;       // 옛 점수 0-100. 새로 쓰지 않고, memory가 없을 때 시작 상태로만 읽는다.
  familiarityAt?: number;     // 퀴즈에서 마지막으로 답한 시각(ms). 점수가 그대로여도 답하면 갱신된다.
  memory?: CardMemory;        // FSRS 기억 상태. 없으면 새 카드(옛 점수만 있으면 effectiveMemory가 시작 상태로 바꾼다).
  /** Opaque version of the last confirmed cloud content. Legacy cards omit it. */
  contentVersion?: string;
}

// 학습 세트 모델
export interface CardSet {
  id: string;
  folderId?: string | null;   // 속한 폴더 ID (없으면 루트)
  userId?: string;
  title: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
}

// 폴더 모델 (세트의 모음)
export interface Folder {
  id: string;
  userId?: string;
  title: string;
  description?: string;
  /** Key of a muted preset color, see the mobile folderStyle presets. */
  color?: string;
  /** Key of a preset icon. */
  icon?: string;
  createdAt: number;
  /** New cards and reviews a day on the today tab; the defaults apply when missing. */
  dailyNew?: number;
  dailyReview?: number;
  /** When the folder was archived (ms). Archived folders and their sets stay out of the library and today's study. */
  archivedAt?: number;
}

// 세트 정렬 옵션
export type SetSortOption = 'name-asc' | 'name-desc' | 'date-desc' | 'date-asc';
