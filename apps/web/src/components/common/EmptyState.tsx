import React from 'react';
import { cn } from '@/lib/utils';
import { Layers } from 'lucide-react';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  className = '',
}) => {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-card bg-muted px-6 py-8 text-center sm:py-12',
        className
      )}
    >
      <div className="mb-1 flex h-14 w-14 items-center justify-center rounded-card bg-card text-primary [&_svg]:h-[26px] [&_svg]:w-[26px]">
        {icon ?? <Layers />}
      </div>
      <h3 className="text-h2 text-foreground">{title}</h3>
      {description && (
        <p className="max-w-sm text-[13px] leading-5 text-muted-foreground">
          {description}
        </p>
      )}
      {action && <div className="mt-3 flex flex-wrap items-center justify-center gap-3">{action}</div>}
    </div>
  );
};
