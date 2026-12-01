import * as React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDialogFocus } from '../../hooks/useDialogFocus';

const DialogTitleContext = React.createContext<string | undefined>(undefined);

export interface DialogProps {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}

export const Dialog: React.FC<DialogProps> = ({ open, onOpenChange, children }) => {
  const titleId = React.useId();
  const containerRef = React.useRef<HTMLDivElement>(null);
  const handleClose = React.useCallback(() => onOpenChange?.(false), [onOpenChange]);
  useDialogFocus(containerRef, open, handleClose);

  if (!open) return null;

  return createPortal(
    <DialogTitleContext.Provider value={titleId}>
      <div
        ref={containerRef}
        tabIndex={-1}
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
      >
        {/* Backdrop */}
        <div
          className="fixed inset-0 bg-overlay/45 transition-opacity duration-200 dark:bg-overlay/65"
          onClick={() => onOpenChange?.(false)}
          aria-hidden="true"
        />
        {children}
      </div>
    </DialogTitleContext.Provider>,
    document.body
  );
};

export const DialogContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & {
    onClose?: () => void;
    showClose?: boolean;
    maxWidth?: 'sm' | 'md' | 'lg' | 'xl';
  }
>(({ className, children, onClose, showClose = true, maxWidth = 'md', ...props }, ref) => {
  const titleId = React.useContext(DialogTitleContext);
  const maxWidthMap = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'relative z-50 grid max-h-[calc(100dvh-2rem)] w-full gap-4 overflow-y-auto overscroll-contain rounded-sheet border border-[color:var(--surface-border)] bg-card p-6 shadow-raised',
        maxWidthMap[maxWidth],
        className
      )}
      {...props}
    >
      {children}
      {showClose && onClose && (
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-muted text-icon transition-colors hover:bg-track focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="닫기"
        >
          <X className="h-5 w-5" />
        </button>
      )}
    </div>
  );
});
DialogContent.displayName = 'DialogContent';

export const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn('flex min-h-10 flex-col justify-center space-y-1.5 pr-12 text-left', className)}
    {...props}
  />
);
DialogHeader.displayName = 'DialogHeader';

export const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      'flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2 pt-2 gap-2 sm:gap-0',
      className
    )}
    {...props}
  />
);
DialogFooter.displayName = 'DialogFooter';

export const DialogTitle = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => {
  const titleId = React.useContext(DialogTitleContext);
  return (
    <h2
      ref={ref}
      id={titleId}
      className={cn(
        'flex items-center gap-2 text-xl font-bold leading-7 tracking-[-0.5px] text-foreground',
        className
      )}
      {...props}
    />
  );
});
DialogTitle.displayName = 'DialogTitle';

export const DialogDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn('text-sm text-muted-foreground leading-relaxed', className)}
    {...props}
  />
));
DialogDescription.displayName = 'DialogDescription';
