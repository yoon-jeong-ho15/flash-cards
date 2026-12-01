import * as React from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' | 'indigo' | 'slate';
  icon?: React.ReactNode;
}

export function Badge({
  className,
  variant = 'default',
  icon,
  children,
  ...props
}: BadgeProps) {
  const variantStyles = {
    default: 'border-transparent bg-primary text-primary-foreground',
    secondary: 'border-transparent bg-accent text-primary',
    destructive: 'border-transparent bg-destructive-soft text-destructive',
    outline: 'border-border text-foreground',
    success: 'border-transparent bg-success-soft text-success',
    warning: 'border-transparent bg-warm-soft text-warm',
    indigo: 'border-transparent bg-accent text-primary',
    slate: 'border-transparent bg-muted text-foreground',
  };

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 select-none',
        variantStyles[variant],
        className
      )}
      {...props}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      {children}
    </div>
  );
}
