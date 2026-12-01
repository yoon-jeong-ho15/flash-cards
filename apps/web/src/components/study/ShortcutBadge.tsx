import React from 'react';

import { cn } from '@/lib/utils';

interface ShortcutBadgeProps {
  className?: string;
}

export const ShortcutBadge: React.FC<ShortcutBadgeProps> = ({ className }) => {
  const kbdClass =
    'pointer-events-none inline-flex h-5 select-none items-center gap-1 rounded-md bg-card px-1.5 font-sans text-[11px] font-semibold text-foreground';

  return (
    <div
      className={cn(
        'hidden select-none flex-wrap items-center justify-center gap-x-4 gap-y-2 py-2 text-[11px] text-muted-foreground md:flex',
        className
      )}
    >
      <div className="flex items-center gap-1.5">
        <kbd className={kbdClass}>Space / ↑ / ↓</kbd>
        <span>뒤집기</span>
      </div>

      <div className="flex items-center gap-1.5">
        <kbd className={kbdClass}>←</kbd>
        <span>이전 카드</span>
      </div>

      <div className="flex items-center gap-1.5">
        <kbd className={kbdClass}>→</kbd>
        <span>다음 카드</span>
      </div>

      <div className="flex items-center gap-1.5">
        <kbd className={kbdClass}>↵ Enter</kbd>
        <span>기억한 표시</span>
      </div>

      <div className="flex items-center gap-1.5">
        <kbd className={kbdClass}>E</kbd>
        <span>카드 수정</span>
      </div>

      <div className="flex items-center gap-1.5">
        <kbd className={kbdClass}>Esc</kbd>
        <span>종료</span>
      </div>
    </div>
  );
};
