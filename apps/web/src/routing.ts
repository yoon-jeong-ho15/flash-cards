import { matchRoutes } from 'react-router';
import { isTodayBundleKind } from '@flashcards/types';
import type { ViewMode } from './types';
import type { FlashcardStoreState } from './store/types';

const routes = [
  { path: '/', id: 'dashboard' },
  { path: '/account', id: 'account' },
  { path: '/folders', id: 'all-folders' },
  { path: '/folders/:folderId', id: 'folder' },
  { path: '/folders/:folderId/study', id: 'folder-study' },
  { path: '/folders/:folderId/quiz', id: 'folder-quiz' },
  { path: '/sets', id: 'all-sets' },
  { path: '/sets/new', id: 'new-set' },
  { path: '/sets/:setId', id: 'set' },
  { path: '/sets/:setId/edit', id: 'edit-set' },
  { path: '/sets/:setId/study', id: 'study' },
  { path: '/sets/:setId/quiz', id: 'quiz' },
  { path: '/today/:group/:bundle/quiz', id: 'today-quiz' },
];

// The URL is the only source of navigation state. ViewMode remains a UI adapter
// for the existing screens and navigation components, not a second state store.
export function resolveView(pathname: string, search = ''): ViewMode | null {
  const match = matchRoutes(routes, pathname)?.[0];
  if (!match) return null;
  const { setId, folderId, group, bundle } = match.params;
  const query = new URLSearchParams(search);
  switch (match.route.id) {
    case 'dashboard': return { type: 'dashboard' };
    case 'account': return { type: 'account' };
    case 'all-folders': return { type: 'all-folders' };
    case 'all-sets': return { type: 'all-sets' };
    case 'folder': return { type: 'folder', folderId: folderId! };
    case 'folder-study': return { type: 'folder-study', folderId: folderId! };
    case 'folder-quiz':
      if (query.get('cards') === 'often-wrong') return { type: 'folder-quiz', folderId: folderId!, mode: 'choice', oftenWrong: true };
      return { type: 'folder-quiz', folderId: folderId!, mode: query.get('mode') === 'list' ? 'list' : 'choice' };
    case 'set': return { type: 'set', setId: setId!, focusCardId: query.get('cardId') || undefined };
    case 'new-set': return { type: 'edit-set', folderId: query.get('folderId') || undefined };
    case 'edit-set': return { type: 'edit-set', setId: setId!, focusCardId: query.get('cardId') || undefined };
    case 'study': return { type: 'study', setId: setId!, notRememberedOnly: query.get('onlyDifficult') === '1', shuffle: query.get('shuffle') === '1' };
    case 'quiz': return { type: 'quiz', setId: setId!, mode: query.get('mode') === 'list' ? 'list' : undefined };
    case 'today-quiz':
      return isTodayBundleKind(bundle) ? { type: 'today-quiz', group: group!, bundle } : null;
    default: return null;
  }
}

export function viewUrl(view: ViewMode): string {
  const query = new URLSearchParams();
  let path: string;
  switch (view.type) {
    case 'dashboard': return '/';
    case 'account': return '/account';
    case 'all-folders': return '/folders';
    case 'all-sets': return '/sets';
    case 'folder': return `/folders/${encodeURIComponent(view.folderId)}`;
    case 'folder-study': return `/folders/${encodeURIComponent(view.folderId)}/study`;
    case 'folder-quiz':
      path = `/folders/${encodeURIComponent(view.folderId)}/quiz`;
      if (view.oftenWrong) query.set('cards', 'often-wrong');
      else if (view.mode === 'list') query.set('mode', 'list');
      break;
    case 'set':
      path = `/sets/${encodeURIComponent(view.setId)}`;
      if (view.focusCardId) query.set('cardId', view.focusCardId);
      break;
    case 'edit-set':
      path = view.setId ? `/sets/${encodeURIComponent(view.setId)}/edit` : '/sets/new';
      if (!view.setId && view.folderId) query.set('folderId', view.folderId);
      if (view.setId && view.focusCardId) query.set('cardId', view.focusCardId);
      break;
    case 'study':
      path = `/sets/${encodeURIComponent(view.setId)}/study`;
      // The query keeps its old name so saved links still work.
      if (view.notRememberedOnly) query.set('onlyDifficult', '1');
      if (view.shuffle) query.set('shuffle', '1');
      break;
    case 'quiz':
      path = `/sets/${encodeURIComponent(view.setId)}/quiz`;
      if (view.mode === 'list') query.set('mode', 'list');
      break;
    case 'today-quiz':
      path = `/today/${encodeURIComponent(view.group)}/${view.bundle}/quiz`;
      break;
  }
  return query.size ? `${path}?${query}` : path;
}

type RouteData = Pick<FlashcardStoreState,
  'isAuthInitialized' | 'isInitialSyncComplete' | 'user' | 'syncStatus' | 'sets' | 'folders'>;

export function routeStatus(view: ViewMode | null, state: RouteData) {
  if (!state.isAuthInitialized) return 'loading';
  if (view?.type === 'account') return 'ready';
  if (state.user && !state.isInitialSyncComplete) return 'loading';
  if (!view) return 'not-found';
  const setId = 'setId' in view ? view.setId : undefined;
  const folderId = 'folderId' in view ? view.folderId : undefined;
  const missing = (setId && !state.sets.some(set => set.id === setId)) ||
    (folderId && !state.folders.some(folder => folder.id === folderId));
  if (!missing) return 'ready';
  if (state.user && state.syncStatus === 'syncing') return 'loading';
  if (state.user && (state.syncStatus === 'error' || state.syncStatus === 'offline')) return 'unavailable';
  return 'missing';
}
