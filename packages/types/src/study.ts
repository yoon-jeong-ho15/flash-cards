import type { Card } from './models.ts';
import { recallLevel } from './recall.ts';
import { shuffled } from './shuffle.ts';

export interface StudySession { ids: string[]; index: number; flipped: boolean; round: number; finished: boolean; shuffle: boolean; again: string[] }
/** notRememberedOnly keeps cards not at the remembered level, new cards included (all cards when none qualify); onlyIds restricts to those cards. */
export function startSession(cards: Card[], shuffle = false, notRememberedOnly = false, round = 1, onlyIds?: string[], now = Date.now()): StudySession {
  let pool = onlyIds ? cards.filter(c => onlyIds.includes(c.id)) : cards;
  if (notRememberedOnly) {
    const notRemembered = pool.filter(c => recallLevel(c, now) !== 'remembered');
    if (notRemembered.length) pool = notRemembered;
  }
  const target = pool.map(c => c.id);
  return { ids: shuffle ? shuffled(target) : target, index: 0, flipped: false, round, finished: !target.length, shuffle, again: [] };
}
/** Session-only mark: remembered for the next round, never stored. */
export function markAgain(session: StudySession, id: string): StudySession {
  const again = session.again.includes(id) ? session.again : [...session.again, id];
  return stepSession({ ...session, again }, 1);
}
/** Resolve against current data so deletions and cloud updates stay visible. The same session when no card is gone. */
export function reconcileSession(session: StudySession, cards: Card[]): StudySession {
  const available = new Set(cards.map(c => c.id));
  if (session.ids.every(id => available.has(id))) return session;
  const currentId = session.ids[session.index];
  const ids = session.ids.filter(id => available.has(id));
  const retainedIndex = ids.indexOf(currentId);
  const index = retainedIndex >= 0 ? retainedIndex : Math.min(session.index, Math.max(0, ids.length - 1));
  return { ...session, ids, again: session.again.filter(id => available.has(id)), index, flipped: retainedIndex < 0 ? false : session.flipped, finished: session.finished || !ids.length };
}
export function stepSession(session: StudySession, delta: -1 | 1): StudySession {
  if (delta === 1 && session.index >= session.ids.length - 1) return { ...session, finished: true };
  return { ...session, index: Math.max(0, session.index + delta), flipped: false };
}
