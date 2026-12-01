import { countPending } from '../../store/syncQueue';
import React, { useMemo, useState } from 'react';
import { ViewMode } from '../../types';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { indexCards } from '../../store/cardSelectors';
import {
  Layers,
  Folder,
  Home,
  Search,
  UserRound,
  Plus,
  FolderPlus,
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeft,
  CloudOff,
  RefreshCw,
  AlertCircle,
  Check,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { coverColor } from '@/lib/learning';
import { cn } from '@/lib/utils';

interface SidebarProps {
  currentView: ViewMode;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onNavigateHome: () => void;
  onNavigateLibrary: () => void;
  onNavigateAccount: () => void;
  onOpenSearch: () => void;
  onNavigateFolder: (folderId: string) => void;
  onNavigateSet: (setId: string) => void;
  onCreateSet: () => void;
  onCreateFolder: () => void;
}

/** Wide-screen navigation: the mobile app's three tabs (오늘 · 라이브러리 · 나) plus a library tree. */
export const Sidebar: React.FC<SidebarProps> = ({
  currentView,
  isCollapsed: collapsed,
  onToggleCollapse,
  onNavigateHome,
  onNavigateLibrary,
  onNavigateAccount,
  onOpenSearch,
  onNavigateFolder,
  onNavigateSet,
  onCreateSet,
  onCreateFolder,
}) => {
  const folders = useFlashcardStore((state) => state.folders);
  const sets = useFlashcardStore((state) => state.sets);
  const cards = useFlashcardStore((state) => state.cards);
  const user = useFlashcardStore((state) => state.user);
  const syncStatus = useFlashcardStore((state) => state.syncStatus);
  const pendingSync = useFlashcardStore((state) => state.pendingSync);
  const login = useFlashcardStore((state) => state.loginWithGoogle);
  const sync = useFlashcardStore((state) => state.initCloudSync);
  const lastSyncedAt = useFlashcardStore((state) => state.lastSyncedAt);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const counts = useMemo(() => indexCards(cards).bySet, [cards]);
  const sortedFolders = useMemo(
    () => [...folders].sort((a, b) => a.title.localeCompare(b.title, 'ko', { numeric: true })),
    [folders]
  );
  const sortedSets = useMemo(
    () => [...sets].sort((a, b) => a.title.localeCompare(b.title, 'ko', { numeric: true })),
    [sets]
  );
  const rootSets = useMemo(() => {
    const folderIds = new Set(folders.map((folder) => folder.id));
    return sortedSets.filter((cardSet) => !cardSet.folderId || !folderIds.has(cardSet.folderId));
  }, [folders, sortedSets]);
  const pendingCount = countPending(pendingSync);
  const handleLogin = async () => {
    setIsLoggingIn(true);
    try {
      await login();
    } catch {
      /* Auth errors are displayed by Navbar. */
    } finally {
      setIsLoggingIn(false);
    }
  };
  const isCurrentSet = (id: string) => 'setId' in currentView && currentView.setId === id;
  const libraryActive = ['all-folders', 'all-sets', 'folder', 'set'].includes(currentView.type);
  const tabs = [
    { key: 'dashboard', label: '오늘', icon: Home, action: onNavigateHome, active: currentView.type === 'dashboard' },
    { key: 'library', label: '라이브러리', icon: Layers, action: onNavigateLibrary, active: libraryActive },
    { key: 'account', label: '나', icon: UserRound, action: onNavigateAccount, active: currentView.type === 'account' },
  ];
  const renderSet = (cardSet: (typeof sets)[number]) => (
    <button
      key={cardSet.id}
      type="button"
      onClick={() => onNavigateSet(cardSet.id)}
      aria-current={isCurrentSet(cardSet.id) ? 'page' : undefined}
      className={cn(
        'flex min-h-9 w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors',
        isCurrentSet(cardSet.id)
          ? 'bg-muted font-semibold text-foreground'
          : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
      )}
    >
      <span aria-hidden="true" style={{ backgroundColor: coverColor(cardSet.id) }} className="h-3 w-3 shrink-0 rounded-[4px]" />
      <span className="min-w-0 flex-1 truncate">{cardSet.title}</span>
      <span className="shrink-0 text-[11px] tabular-nums opacity-70">
        {counts.get(cardSet.id)?.length ?? 0}
      </span>
    </button>
  );
  const syncLabel = !user
    ? '이 브라우저에 저장 중'
    : syncStatus === 'synced'
      ? '동기화 완료'
      : syncStatus === 'syncing'
        ? '동기화 중'
        : syncStatus === 'pending'
          ? '삭제 확인 대기 중'
          : syncStatus === 'error'
            ? '동기화 다시 시도'
            : `오프라인${pendingCount ? ` (${pendingCount})` : ''}`;
  return (
    <aside
      aria-label="사이드바"
      className={cn(
        'sticky top-0 z-30 hidden h-screen shrink-0 border-r border-border bg-card transition-[width] duration-200 lg:block',
        collapsed ? 'w-[76px]' : 'w-64'
      )}
    >
      <div className="flex h-full flex-col">
        <div className={cn('flex h-14 shrink-0 items-center gap-2 px-4', collapsed && 'justify-center px-2')}>
          {!collapsed && (
            <button
              type="button"
              onClick={onNavigateHome}
              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              aria-label="Flashcards 홈"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
                <Layers className="h-[18px] w-[18px]" />
              </span>
              <span className="text-[17px] font-bold tracking-[-0.3px]">Flashcards</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            className="flex h-9 w-9 items-center justify-center rounded-full text-icon transition-colors hover:bg-muted"
            title={collapsed ? '사이드바 펼치기' : '사이드바 접기'}
            aria-label={collapsed ? '사이드바 펼치기' : '사이드바 접기'}
          >
            {collapsed ? <PanelLeft className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
          </button>
        </div>
        <div className={cn('space-y-3 px-3 pt-2', collapsed && 'px-2')}>
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="검색"
            aria-haspopup="dialog"
            aria-keyshortcuts="Meta+K Control+K"
            title="검색 (⌘K)"
            className={cn(
              'flex h-10 w-full items-center gap-2.5 rounded-control bg-muted px-3 text-[13px] text-muted-foreground transition-colors hover:bg-track',
              collapsed && 'justify-center px-0'
            )}
          >
            <Search className="h-4 w-4 text-icon" />
            {!collapsed && (
              <>
                <span className="flex-1 text-left">검색</span>
                <kbd className="rounded-md bg-card px-1.5 py-0.5 font-sans text-[11px] font-semibold text-muted-foreground">⌘K</kbd>
              </>
            )}
          </button>
          <nav aria-label="주 메뉴" className="space-y-0.5">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={tab.action}
                aria-current={tab.active ? 'page' : undefined}
                title={tab.label}
                aria-label={collapsed ? tab.label : undefined}
                className={cn(
                  'flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-[15px] transition-colors',
                  tab.active
                    ? 'bg-muted font-bold text-foreground'
                    : 'font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                  collapsed && 'justify-center px-0'
                )}
              >
                <tab.icon className={cn('h-5 w-5', tab.active ? 'text-foreground' : 'text-icon')} />
                {!collapsed && <span className="flex-1 text-left">{tab.label}</span>}
              </button>
            ))}
          </nav>
          <div className={cn('flex gap-2', collapsed && 'flex-col')}>
            <Button
              onClick={onCreateSet}
              className={cn('flex-1', collapsed && 'h-11 min-h-0 px-0')}
              aria-label="새 세트 만들기"
              title="새 세트 만들기"
              leftIcon={<Plus className="h-[18px] w-[18px]" />}
            >
              {!collapsed && '새 세트'}
            </Button>
            <Button
              variant="secondary"
              size="icon"
              onClick={onCreateFolder}
              className={cn('h-12 w-12 rounded-control', collapsed && 'h-11 w-full')}
              aria-label="새 폴더 만들기"
              title="새 폴더 만들기"
            >
              <FolderPlus className="h-5 w-5" />
            </Button>
          </div>
        </div>
        <div className={cn('no-scrollbar mt-5 min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4', collapsed && 'px-2')}>
          {!collapsed && (
            <>
              <h2 className="text-label mb-2 px-2">내 라이브러리</h2>
              {!folders.length && !sets.length && (
                <p className="rounded-control bg-muted p-3 text-xs leading-5 text-muted-foreground">
                  배우고 싶은 것들을 이곳에 차곡차곡 모아보세요.
                </p>
              )}
              {sortedFolders.map((folder) => {
                const folderSets = sortedSets.filter((cardSet) => cardSet.folderId === folder.id);
                const isExpanded =
                  expanded[folder.id] ??
                  ((currentView.type === 'folder' && currentView.folderId === folder.id) ||
                    folderSets.some((cardSet) => isCurrentSet(cardSet.id)));
                const selected = currentView.type === 'folder' && currentView.folderId === folder.id;
                return (
                  <div key={folder.id} className="mb-0.5">
                    <div className={cn('flex min-w-0 items-center rounded-lg hover:bg-muted/70', selected && 'bg-muted')}>
                      <button
                        type="button"
                        className="flex h-9 w-7 shrink-0 items-center justify-center text-icon hover:text-foreground"
                        onClick={() => setExpanded((prev) => ({ ...prev, [folder.id]: !isExpanded }))}
                        aria-label={`${folder.title} ${isExpanded ? '접기' : '펼치기'}`}
                        aria-expanded={isExpanded}
                      >
                        {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigateFolder(folder.id)}
                        aria-current={selected ? 'page' : undefined}
                        className={cn('flex min-h-9 min-w-0 flex-1 items-center gap-2 pr-2.5 text-left text-[13px]', selected ? 'font-semibold' : 'text-foreground')}
                      >
                        <Folder className="h-4 w-4 shrink-0 text-icon" />
                        <span className="min-w-0 flex-1 truncate">{folder.title}</span>
                        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{folderSets.length}</span>
                      </button>
                    </div>
                    {isExpanded && (
                      <div className="ml-[13px] min-w-0 space-y-0.5 border-l border-border py-0.5 pl-2">
                        {folderSets.length ? (
                          folderSets.map(renderSet)
                        ) : (
                          <p className="px-2.5 py-2 text-xs text-muted-foreground">아직 세트가 없어요.</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {rootSets.length > 0 && <div className="mt-1 space-y-0.5">{rootSets.map(renderSet)}</div>}
            </>
          )}
        </div>
        <div className={cn('shrink-0 border-t border-border p-3', collapsed && 'px-2')}>
          {user ? (
            <div className={cn('flex items-center gap-2.5 rounded-control p-1.5', collapsed && 'justify-center')}>
              <button
                type="button"
                onClick={onNavigateAccount}
                aria-label="내 계정"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-primary"
              >
                {(user.displayName || user.email || 'U')[0].toUpperCase()}
              </button>
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold">{user.displayName || '내 계정'}</p>
                  <button
                    type="button"
                    onClick={() => void sync()}
                    disabled={syncStatus === 'syncing'}
                    title={lastSyncedAt ? `마지막 동기화: ${new Date(lastSyncedAt).toLocaleString('ko-KR')}` : '동기화 재시도'}
                    className={cn(
                      'mt-0.5 flex items-center gap-1 text-[11px] font-medium hover:underline',
                      syncStatus === 'error' ? 'text-destructive' : syncStatus === 'synced' ? 'text-success' : 'text-muted-foreground'
                    )}
                  >
                    {syncStatus === 'syncing' ? (
                      <RefreshCw className="h-3 w-3 animate-spin" />
                    ) : syncStatus === 'synced' ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <AlertCircle className="h-3 w-3" />
                    )}
                    {syncLabel}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {!collapsed && (
                <p className="mb-2 flex items-center gap-1.5 px-1 text-[11px] font-medium text-muted-foreground">
                  <CloudOff className="h-3.5 w-3.5" />
                  {syncLabel}
                </p>
              )}
              <Button
                variant="secondary"
                size="sm"
                className={cn('w-full', collapsed && 'px-0')}
                isLoading={isLoggingIn}
                onClick={handleLogin}
                aria-label="Google 로그인"
                leftIcon={<span aria-hidden="true" className="text-base font-bold">G</span>}
              >
                {!collapsed && 'Google로 로그인'}
              </Button>
            </>
          )}
        </div>
      </div>
    </aside>
  );
};
