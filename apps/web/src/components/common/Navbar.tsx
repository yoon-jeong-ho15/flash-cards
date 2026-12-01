import React, { useState } from 'react';
import { ViewMode } from '../../types';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { ChevronLeft, ChevronRight, AlertCircle, Layers, Search } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { coverColor } from '@/lib/learning';

/** Tab roots show the tab bar; every other screen is "pushed" on top of them and gets a back button. */
export const isTabRoot = (view: ViewMode) =>
  view.type === 'dashboard' || view.type === 'all-folders' || view.type === 'account';

const viewLabels: Partial<Record<ViewMode['type'], string>> = {
  dashboard: '오늘',
  'all-sets': '모든 세트',
  'all-folders': '라이브러리',
  account: '나',
};

interface NavbarProps {
  currentView: ViewMode;
  onBack: () => void;
  onOpenSearch: () => void;
  onNavigateHome: () => void;
  onNavigateLibrary: () => void;
  onNavigateFolder: (id: string) => void;
  onNavigateAccount: () => void;
}

/** The screen header: a back button on pushed screens, the screen title, and search. */
export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  onBack,
  onOpenSearch,
  onNavigateHome,
  onNavigateLibrary,
  onNavigateFolder,
  onNavigateAccount,
}) => {
  const folders = useFlashcardStore((state) => state.folders);
  const sets = useFlashcardStore((state) => state.sets);
  const user = useFlashcardStore((state) => state.user);
  const syncStatus = useFlashcardStore((state) => state.syncStatus);
  const login = useFlashcardStore((state) => state.loginWithGoogle);
  const authError = useFlashcardStore((state) => state.authError);
  const setAuthError = useFlashcardStore((state) => state.setAuthError);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const root = isTabRoot(currentView);
  const cardSet =
    'setId' in currentView ? sets.find((item) => item.id === currentView.setId) : undefined;
  const folderId = 'folderId' in currentView ? currentView.folderId : cardSet?.folderId;
  const folder = folders.find((item) => item.id === folderId);
  const label =
    viewLabels[currentView.type] ??
    (currentView.type === 'edit-set' && !currentView.setId
      ? '새 학습 세트'
      : cardSet?.title || folder?.title || '');
  const handleLogin = async () => {
    setIsLoggingIn(true);
    try {
      await login();
    } catch {
      /* Auth error is rendered below. */
    } finally {
      setIsLoggingIn(false);
    }
  };
  const syncProblem = user && (syncStatus === 'error' || syncStatus === 'offline');
  return (
    <>
      <header
        style={currentView.type === 'set' ? ({ '--header-cover': coverColor(currentView.setId) } as React.CSSProperties) : undefined}
        className={cn(
          'sticky top-0 z-40 h-14 shrink-0 bg-background/90 backdrop-blur-xl',
          currentView.type === 'set' && 'max-sm:bg-[var(--header-cover)] max-sm:backdrop-blur-none'
        )}
      >
        <div className="mx-auto flex h-full max-w-[1120px] items-center gap-1 px-2 sm:px-4 lg:px-8">
          {!root && (
            <button type="button" onClick={onBack} aria-label="뒤로 가기" title="뒤로 가기" className="icon-button">
              <ChevronLeft className="h-6 w-6" />
            </button>
          )}
          {/* Narrow screens: the brand on "today", otherwise the screen title. */}
          <div className="min-w-0 flex-1 px-2 lg:hidden">
            {currentView.type === 'dashboard' ? (
              <button
                type="button"
                onClick={onNavigateHome}
                aria-label="Flashcards 홈"
                className="flex items-center gap-2 text-[17px] font-bold tracking-tight"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Layers className="h-4 w-4" />
                </span>
                Flashcards
              </button>
            ) : (
              <p className={cn('truncate font-bold', root ? 'page-title' : 'text-[17px] tracking-[-0.3px]')}>
                {label}
              </p>
            )}
          </div>
          {/* Wide screens: where you are, with a way up. */}
          <nav aria-label="현재 위치" className="hidden min-w-0 flex-1 items-center gap-1.5 px-2 text-sm lg:flex">
            {currentView.type === 'dashboard' ? (
              <span aria-current="page" className="font-semibold">오늘</span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={currentView.type === 'account' ? onNavigateHome : onNavigateLibrary}
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                >
                  {currentView.type === 'account' ? '오늘' : '라이브러리'}
                </button>
                {folder && currentView.type !== 'folder' && (
                  <>
                    <ChevronRight className="h-3.5 w-3.5 text-icon" />
                    <button
                      type="button"
                      onClick={() => onNavigateFolder(folder.id)}
                      className="max-w-40 truncate text-muted-foreground hover:text-foreground"
                    >
                      {folder.title}
                    </button>
                  </>
                )}
                {currentView.type !== 'all-folders' && (
                  <>
                    <ChevronRight className="h-3.5 w-3.5 text-icon" />
                    <span aria-current="page" className="min-w-0 truncate font-semibold">
                      {label}
                    </span>
                  </>
                )}
              </>
            )}
          </nav>
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="검색"
            aria-haspopup="dialog"
            aria-keyshortcuts="Meta+K Control+K"
            title="검색 (⌘K)"
            className="icon-button lg:hidden"
          >
            <Search className="h-[22px] w-[22px]" />
          </button>
          <div className="flex shrink-0 items-center lg:hidden">
            {user ? (
              <button
                type="button"
                onClick={onNavigateAccount}
                aria-label={syncProblem ? '내 계정, 동기화 확인 필요' : '내 계정'}
                className="relative ml-1 flex h-9 w-9 items-center justify-center rounded-full bg-accent text-xs font-bold text-primary"
              >
                {(user.displayName || user.email || 'U')[0].toUpperCase()}
                {syncProblem && (
                  <span className={cn('absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-background', syncStatus === 'error' ? 'bg-destructive' : 'bg-icon')} />
                )}
              </button>
            ) : (
              <Button variant="secondary" size="sm" className="ml-1 h-9 px-3 text-[13px]" onClick={handleLogin} isLoading={isLoggingIn}>
                로그인
              </Button>
            )}
          </div>
        </div>
      </header>
      {authError && (
        <Modal
          isOpen
          onClose={() => setAuthError(null)}
          title="로그인 안내"
          icon={<AlertCircle className="h-5 w-5 text-warm" />}
          maxWidth="sm"
        >
          <p className="text-sm leading-relaxed text-muted-foreground">{authError}</p>
          <div className="mt-5 flex justify-end">
            <Button onClick={() => setAuthError(null)}>확인</Button>
          </div>
        </Modal>
      )}
    </>
  );
};
