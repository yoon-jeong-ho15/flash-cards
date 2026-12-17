// 사용자 프로필 모델
export interface UserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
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
  learned: boolean;           // 학습 완료 여부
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
}

// UI 뷰 모드
export type ViewMode =
  | { type: 'dashboard' }
  | { type: 'all-folders' }
  | { type: 'all-sets' }
  | { type: 'folder'; folderId: string }
  | { type: 'set'; setId: string; focusCardId?: string }
  | { type: 'edit-set'; setId?: string; folderId?: string; focusCardId?: string } // setId가 없으면 신규 생성
  | { type: 'study'; setId: string; onlyDifficult?: boolean; shuffle?: boolean }
  | { type: 'quiz'; setId: string };

// 세트 정렬 옵션
export type SetSortOption = 'name-asc' | 'name-desc' | 'date-desc' | 'date-asc';

// 학습 통계 결과 모델
export interface StudyResultStats {
  setTitle: string;
  totalCards: number;
  roundCount: number;
  difficultCardsCount: number;
  masteredCount: number;
}

/** Result of a single Firestore operation within a larger sync pass. */
export type SyncWriteResult =
  | { key: string; outcome: 'written'; contentVersion?: string }
  | { key: string; outcome: 'missing' | 'not-sent' }
  | { key: string; outcome: 'conflict'; serverCard: Card };
export type RecordSyncWrites = (results: SyncWriteResult[]) => Promise<void>;

export interface MissingCardSyncInput {
  sameRevision: boolean;
  currentLearnedOnly: boolean;
}

export type MissingCardSyncDecision = 'remove' | 'preserve-copy';

/** Decides whether a remotely missing card should be removed locally or preserved as a new unsent copy. */
export function decideMissingCardSync({
  sameRevision,
  currentLearnedOnly,
}: MissingCardSyncInput): MissingCardSyncDecision {
  return sameRevision || currentLearnedOnly ? 'remove' : 'preserve-copy';
}

export interface CardLearnedFollowUpInput {
  sameRevision: boolean;
  sentLearnedOnly: boolean;
  currentLearnedOnly: boolean;
  sentRevision?: number;
  sentContentRevision?: number;
  currentRevision?: number;
  currentContentRevision?: number;
}

/** Decides whether a card edited during a confirmed body write only needs a learned-state follow-up. */
export function shouldPromoteCardToLearnedOnly({
  sameRevision,
  sentLearnedOnly,
  currentLearnedOnly,
  sentRevision,
  sentContentRevision,
  currentRevision,
  currentContentRevision,
}: CardLearnedFollowUpInput): boolean {
  if (sameRevision || sentLearnedOnly || currentLearnedOnly) return false;
  const sentContent = sentContentRevision ?? sentRevision;
  const currentContent = currentContentRevision ?? currentRevision;
  return sentContent !== undefined && currentContent === sentContent;
}

// ---- 객관식 테스트 (뜻 보고 앞면 고르기) ----

/** One multiple-choice question: show the card's back, pick its front among `choiceIds`. */
export interface QuizQuestion {
  cardId: string;
  choiceIds: string[];
}

export interface QuizOptions {
  /** Choices per question, the answer included. Fewer when the set has fewer distinct fronts. */
  choiceCount?: number;
  random?: () => number;
  /** Ask only these cards (e.g. a retry of wrong answers). Distractors still come from every card. */
  onlyIds?: string[];
}

export const QUIZ_CHOICE_COUNT = 4;

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** A quiz needs at least two cards whose fronts look different, or every question would be a giveaway. */
export function canBuildQuiz<T extends { id: string }>(cards: T[], frontKey: (card: T) => string): boolean {
  return new Set(cards.map(frontKey)).size >= 2;
}

/** Above this, a wrong choice is a near-duplicate of the answer ("check in" vs "check-in"): a last resort only. */
export const QUIZ_TOO_SIMILAR = 0.9;

/**
 * Letters and digits of a front key's visible text (what precedes the NUL separator), so "check in" and
 * "check-in" compare as equal. Keys without a separator (no text, no image) have none.
 */
const keyText = (key: string) => {
  const at = key.indexOf('\u0000');
  return at < 0 ? '' : key.slice(0, at).replace(/[^\p{L}\p{N}]/gu, '');
};

/** Two-character pieces of the text; padded so one-character fronts still have some. */
function bigrams(text: string): Set<string> {
  const padded = ` ${text} `;
  const grams = new Set<string>();
  for (let i = 0; i < padded.length - 1; i++) grams.add(padded.slice(i, i + 2));
  return grams;
}

/** 0–1: how alike two fronts read, by length and by the pieces of text they share. Empty text scores 0. */
export function frontSimilarity(a: string, b: string, gramsA = bigrams(a), gramsB = bigrams(b)): number {
  if (!a || !b) return 0;
  const length = Math.min(a.length, b.length) / Math.max(a.length, b.length);
  let shared = 0;
  for (const gram of gramsA) if (gramsB.has(gram)) shared++;
  const union = gramsA.size + gramsB.size - shared;
  return 0.4 * length + 0.6 * (union ? shared / union : 0);
}

/**
 * Builds a shuffled multiple-choice quiz. Wrong choices are other cards from the same pool whose
 * front (as given by `frontKey`) differs from the answer and from each other, so no two choices look alike.
 * Fronts that read like the answer (similar length and letters) are preferred: drawn from the closest few,
 * weighted by similarity, so the same question does not always come with the same wrong choices.
 *
 * `frontKey` returns the normalized visible text, a NUL, then anything else that tells fronts apart (an image URL).
 */
export function buildQuiz<T extends { id: string }>(
  cards: T[],
  frontKey: (card: T) => string,
  { choiceCount = QUIZ_CHOICE_COUNT, random = Math.random, onlyIds }: QuizOptions = {}
): QuizQuestion[] {
  const need = choiceCount - 1;
  const keys = new Map(cards.map((card) => [card.id, frontKey(card)]));
  // One candidate per distinct front, picked at random among cards that look the same.
  const fronts = new Map<string, { id: string; text: string; grams: Set<string> }>();
  for (const card of shuffle(cards, random)) {
    const key = keys.get(card.id)!;
    if (fronts.has(key)) continue;
    const text = keyText(key);
    fronts.set(key, { id: card.id, text, grams: bigrams(text) });
  }
  const asked = onlyIds ? new Set(onlyIds) : null;
  const questions: QuizQuestion[] = [];
  for (const card of shuffle(asked ? cards.filter((c) => asked.has(c.id)) : cards, random)) {
    const answerKey = keys.get(card.id)!;
    const answer = fronts.get(answerKey)!;
    const scored = shuffle([...fronts].filter(([key]) => key !== answerKey), random).map(([, front]) => {
      const score = frontSimilarity(answer.text, front.text, answer.grams, front.grams);
      // Near-duplicates go last: used only when nothing else is left.
      return { id: front.id, rank: score >= QUIZ_TOO_SIMILAR ? -1 : score };
    });
    // Ties keep the shuffled order, so an image-only answer gets random choices.
    scored.sort((a, b) => b.rank - a.rank);
    const closest = scored.filter((d) => d.rank >= 0).slice(0, need * 2);
    // Weighted draw without replacement (Efraimidis–Spirakis): closer fronts are likelier, equals stay random.
    const distractors = closest
      .map((d) => ({ ...d, draw: random() ** (1 / (d.rank + 0.05)) }))
      .sort((a, b) => b.draw - a.draw)
      .slice(0, need)
      .map((d) => d.id);
    // Too few ordinary fronts: fill with the near-duplicates, which `scored` keeps last.
    for (const d of scored.slice(closest.length)) if (distractors.length < need) distractors.push(d.id);
    if (!distractors.length) continue;
    questions.push({ cardId: card.id, choiceIds: shuffle([card.id, ...distractors], random) });
  }
  return questions;
}

/** Drops questions and choices whose cards were deleted mid-quiz; a question left with one choice is dropped. */
export function reconcileQuiz(questions: QuizQuestion[], existingIds: Set<string>): QuizQuestion[] {
  return questions
    .filter((q) => existingIds.has(q.cardId))
    .map((q) => ({ ...q, choiceIds: q.choiceIds.filter((id) => existingIds.has(id)) }))
    .filter((q) => q.choiceIds.length > 1);
}
