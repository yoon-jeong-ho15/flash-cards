import React from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface StickyActionBarProps {
  onBack?: () => void;
  backLabel?: string;
  backTitle?: string;
  iconOnlyBack?: boolean;
  title?: React.ReactNode;
  description?: React.ReactNode;
  left?: React.ReactNode;
  right?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  contentClassName?: string;
}

export const StickyActionBar: React.FC<StickyActionBarProps> = ({
  onBack,
  backLabel = '뒤로 가기',
  backTitle,
  iconOnlyBack = false,
  title,
  description,
  left,
  right,
  children,
  className,
  contentClassName,
}) => {
  return (
    <div
      className={cn(
        'sticky top-0 z-30 w-full bg-background/90 backdrop-blur-xl',
        className
      )}
    >
      <div
        className={cn(
          'mx-auto flex min-h-14 max-w-[1120px] items-center justify-between gap-3 px-2 py-2 sm:px-4 lg:px-8',
          contentClassName
        )}
      >
        {/* 좌측 영역 */}
        {left ? (
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">{left}</div>
        ) : onBack || title ? (
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            {onBack && (
              <Button
                variant="ghost"
                size={iconOnlyBack ? 'icon' : 'sm'}
                onClick={onBack}
                leftIcon={iconOnlyBack ? undefined : <ArrowLeft className="w-4 h-4" />}
                className={cn(
                  'shrink-0 text-foreground',
                  iconOnlyBack && 'h-11 w-11'
                )}
                title={backTitle || backLabel}
                aria-label={backTitle || backLabel}
              >
                {iconOnlyBack ? <X className="h-6 w-6" /> : <span>{backLabel}</span>}
              </Button>
            )}

            {(title || description) && (
              <div className="min-w-0">
                {typeof title === 'string' ? (
                  <h1 className="truncate text-[17px] font-bold tracking-[-0.3px] text-foreground">
                    {title}
                  </h1>
                ) : (
                  title
                )}
                {description &&
                  (typeof description === 'string' ? (
                    <p className="truncate text-xs font-medium text-muted-foreground">
                      {description}
                    </p>
                  ) : (
                    description
                  ))}
              </div>
            )}
          </div>
        ) : null}

        {/* 우측 액션 영역 */}
        {right ? (
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">{right}</div>
        ) : (
          children
        )}
      </div>
    </div>
  );
};
