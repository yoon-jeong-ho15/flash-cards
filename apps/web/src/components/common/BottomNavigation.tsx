import React, { useEffect, useState } from 'react';
import { Home, Layers, UserRound, Plus, X, Folder } from 'lucide-react';
import type { ViewMode } from '../../types';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { cn } from '@/lib/utils';

/** The mobile app's tab bar (오늘 · 라이브러리 · 나) with its floating create button, for narrow screens. */
export function BottomNavigation({
  currentView,
  onHome,
  onLibrary,
  onAccount,
  onCreateSet,
  onCreateFolder,
}: {
  currentView: ViewMode;
  onHome: () => void;
  onLibrary: () => void;
  onAccount: () => void;
  onCreateSet: () => void;
  onCreateFolder: () => void;
}) {
  const user = useFlashcardStore((state) => state.user);
  const syncStatus = useFlashcardStore((state) => state.syncStatus);
  const [creating, setCreating] = useState(false);
  const active =
    currentView.type === 'dashboard' ? 'home' : currentView.type === 'account' ? 'account' : 'library';
  const syncProblem = user && (syncStatus === 'error' || syncStatus === 'offline');
  useEffect(() => {
    if (!creating) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCreating(false);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [creating]);
  const create = (action: () => void) => {
    setCreating(false);
    action();
  };
  return (
    <div className="lg:hidden">
      {creating && (
        <div aria-hidden="true" onClick={() => setCreating(false)} className="fixed inset-0 z-40 bg-overlay/45" />
      )}
      {active !== 'account' && (
        <div className="mobile-fab fixed bottom-[calc(72px+env(safe-area-inset-bottom))] right-5 z-50 flex flex-col items-end gap-3">
          {creating && (
            <>
              {[
                { label: '새 세트', icon: Layers, action: onCreateSet },
                { label: '새 폴더', icon: Folder, action: onCreateFolder },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => create(item.action)}
                  className="flex min-h-12 items-center gap-2.5 rounded-full bg-card px-[18px] text-[15px] font-bold shadow-raised transition-colors hover:bg-muted"
                >
                  <item.icon className="h-5 w-5 text-primary" />
                  {item.label}
                </button>
              ))}
            </>
          )}
          <button
            type="button"
            onClick={() => setCreating((open) => !open)}
            aria-label={creating ? '만들기 메뉴 닫기' : '새로 만들기'}
            aria-expanded={creating}
            className="flex h-14 w-14 items-center justify-center rounded-[20px] bg-primary text-primary-foreground shadow-[0_8px_20px_rgb(var(--primary)/0.3)] transition-colors hover:bg-primary-pressed active:scale-95"
          >
            {creating ? <X className="h-[26px] w-[26px]" /> : <Plus className="h-[26px] w-[26px]" />}
          </button>
        </div>
      )}
      <nav
        aria-label="빠른 탐색"
        className="mobile-nav fixed inset-x-0 bottom-0 z-40 bg-card shadow-[0_-1px_0_rgb(var(--border))]"
      >
        <div className="mx-auto flex max-w-[720px] px-6 pb-1 pt-1.5">
          {[
            { id: 'home', label: '오늘', icon: Home, action: onHome },
            { id: 'library', label: '라이브러리', icon: Layers, action: onLibrary },
            { id: 'account', label: '나', icon: UserRound, action: onAccount },
          ].map((item) => {
            const selected = active === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setCreating(false);
                  item.action();
                }}
                aria-current={selected ? 'page' : undefined}
                aria-label={item.id === 'account' && syncProblem ? `${item.label}, 동기화 확인 필요` : undefined}
                className="flex min-h-[52px] flex-1 flex-col items-center justify-center gap-[3px] transition-opacity active:opacity-60"
              >
                <span className="relative">
                  <item.icon className={cn('h-6 w-6', selected ? 'text-foreground' : 'text-icon')} strokeWidth={selected ? 2.25 : 2} />
                  {item.id === 'account' && syncProblem && (
                    <span className={cn('absolute -right-[3px] -top-px h-[9px] w-[9px] rounded-full border-2 border-card', syncStatus === 'error' ? 'bg-destructive' : 'bg-muted-foreground')} />
                  )}
                </span>
                <span className={cn('text-[11px]', selected ? 'font-bold text-foreground' : 'font-medium text-muted-foreground')}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
