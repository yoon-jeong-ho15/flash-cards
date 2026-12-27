import { StateCreator } from 'zustand';
import { FlashcardStoreState, CardSlice } from '../types';
import { Card, CardSet, effectiveMemory, gradeOf, PROGRESS_FIELDS, recordTodayResult, reviewMemory } from '../../types';
import { recordStoredAnswer } from '../../services/studyLogStorage';
import { loadTodayPicks, saveTodayPicks } from '../../services/todayStorage';

const touchSet = (sets: CardSet[], id: string) => sets.map(item =>
  item.id === id ? { ...item, updatedAt: Date.now() } : item);
const isProgressUpdate = (updates: object) => Object.keys(updates).length > 0 &&
  Object.keys(updates).every(key => (PROGRESS_FIELDS as readonly string[]).includes(key));

export const createCardSlice: StateCreator<FlashcardStoreState, [], [], CardSlice> = (_set, get) => ({
  cards: [],
  addCard: async data => {
    const id = `card-${crypto.randomUUID()}`;
    await get().applyChanges(state => {
      if (!state.sets.some(item => item.id === data.setId)) throw new Error('세트가 삭제되었습니다.');
      return { cards: [...state.cards, { ...data, id, userId: state.user?.uid,
        order: data.order ?? Math.max(-1, ...state.cards.filter(c => c.setId === data.setId).map(c => c.order ?? -1)) + 1 }],
      sets: touchSet(state.sets, data.setId) };
    });
    return id;
  },
  updateCard: (id, updates) => get().applyChanges(state => {
    const card = state.cards.find(c => c.id === id);
    if (!card) throw new Error('카드가 다른 탭에서 삭제되었습니다.');
    return { cards: state.cards.map(c => c.id === id ? { ...c, ...updates } : c),
      sets: card ? touchSet(state.sets, card.setId) : state.sets };
  }, isProgressUpdate(updates) ? 'progress' : undefined),
  deleteCard: async id => {
    await get().applyChanges(state => {
      const card = state.cards.find(c => c.id === id);
      return { cards: state.cards.filter(c => c.id !== id),
        sets: card ? touchSet(state.sets, card.setId) : state.sets };
    });
  },
  saveSetWithCards: async (setId, data, items, base) => {
    const id = setId || `set-${crypto.randomUUID()}`;
    // Capture the edit base before waiting for the lock. The editor supplies its
    // original base even when external refreshes have already updated the store.
    const original = base || { set: get().sets.find(item => item.id === id),
      cards: get().cards.filter(card => card.setId === id) };
    await get().applyChanges(state => {
      const now = Date.now();
      const previous = state.sets.find(item => item.id === id);
      if (setId && !previous) throw new Error('세트가 다른 탭에서 삭제되었습니다. 입력 내용을 새 세트로 저장해 주세요.');
      const desired = { title: data.title.trim(), description: data.description?.trim() || undefined, folderId: data.folderId || null };
      const cardSet: CardSet = { ...previous, id, userId: state.user?.uid,
        title: previous?.title || desired.title, createdAt: previous?.createdAt ?? now, updatedAt: now };
      for (const key of ['title', 'description', 'folderId'] as const) {
        const oldValue = key === 'folderId' ? original.set?.folderId || null :
          key === 'description' ? original.set?.description?.trim() || undefined : original.set?.title;
        if (!original.set || desired[key] !== oldValue) {
          Object.assign(cardSet, { [key]: desired[key] });
        }
      }
      if (cardSet.folderId && !state.folders.some(folder => folder.id === cardSet.folderId)) {
        throw new Error('폴더가 삭제되었습니다. 다른 폴더를 선택해 주세요.');
      }
      const oldCards = new Map(original.cards.map(card => [card.id, card]));
      const desiredCards: Card[] = items.map((item, index) => ({ ...item, id: item.id || `card-${crypto.randomUUID()}`,
        setId: id, userId: state.user?.uid, order: index,
        backImageUrl: item.backImageUrl || item.imageUrl, imageUrl: item.backImageUrl || item.imageUrl }));
      const desiredById = new Map(desiredCards.map(card => [card.id, card]));
      // Scores are not edited here: an existing card keeps its latest stored progress.
      const fields = ['termRichText', 'definitionRichText', 'frontImageUrl', 'backImageUrl', 'imageUrl', 'order'] as const;
      const oldValue = (card: Card, field: typeof fields[number]) =>
        field === 'backImageUrl' || field === 'imageUrl' ? card.backImageUrl || card.imageUrl : card[field];
      const latestCards = state.cards.filter(card => card.setId === id);
      const latestIds = new Set(latestCards.map(card => card.id));
      for (const card of desiredCards) {
        const old = oldCards.get(card.id);
        if (old && !latestIds.has(card.id) && fields.some(field => field !== 'order' && card[field] !== oldValue(old, field))) {
          throw new Error('수정 중인 카드가 다른 탭에서 삭제되었습니다. 입력 내용을 복사한 뒤 다시 불러와 주세요.');
        }
      }
      const merged = latestCards.flatMap(card => {
        const old = oldCards.get(card.id);
        if (!old) return [card]; // Added in another tab; this form never removed it.
        const desiredCard = desiredById.get(card.id);
        if (!desiredCard) return []; // Explicit removal of a card in the edit base.
        const patch: Partial<Card> = {};
        for (const field of fields) if (desiredCard[field] !== oldValue(old, field)) Object.assign(patch, { [field]: desiredCard[field] });
        return [Object.keys(patch).length ? { ...card, ...patch } : card];
      });
      // A deleted card is never recreated from stale form input. New form cards
      // have fresh IDs; independent additions from both tabs survive.
      merged.push(...desiredCards.filter(card => !oldCards.has(card.id)));
      return { sets: previous ? state.sets.map(item => item.id === id ? cardSet : item) : [cardSet, ...state.sets],
        cards: [...state.cards.filter(card => card.setId !== id), ...merged] };
    });
    return id;
  },
  recordReview: async (id, answer) => {
    // A card deleted elsewhere (for example during a quiz) is skipped without a write.
    const unansweredCard = get().cards.find(card => card.id === id);
    if (!unansweredCard) return;
    const now = Date.now();
    const uid = get().user?.uid;
    // Before the card, whose sync takes it along. Without the card's answer it counts for nothing.
    const picks = loadTodayPicks(uid);
    const next = picks && recordTodayResult(picks, unansweredCard, answer, now);
    if (next && next !== picks) saveTodayPicks(uid, next);
    // familiarity/familiarityAt stay as they are: they are only the starting point for a card
    // that has no memory yet.
    let isRecorded = false;
    await get().applyChanges(state => {
      // Another tab may have deleted the card since this one last looked.
      isRecorded = state.cards.some(card => card.id === id);
      return { cards: state.cards.map(card => card.id === id ? { ...card,
        memory: reviewMemory(effectiveMemory(card), gradeOf(answer), now) } : card) };
    }, 'progress', () => {
      if (isRecorded && recordStoredAnswer(uid, answer, now)) get().refreshStudyLog();
    });
  },
  resetSetProgress: setId => get().applyChanges(state => ({
    cards: state.cards.map(card => {
      if (card.setId !== setId) return card;
      const { familiarity, familiarityAt, memory, ...rest } = card;
      return rest;
    }),
  }), 'progress'),
});
