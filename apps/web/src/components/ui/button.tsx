import * as React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'destructive' | 'outline' | 'secondary' | 'success' | 'ghost' | 'link';
  size?: 'default' | 'sm' | 'lg' | 'icon';
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const buttonVariants = ({
  variant = 'default',
  size = 'default',
  className = '',
}: {
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  className?: string;
} = {}) => {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-control text-[15px] font-bold transition-[background-color,color,box-shadow,transform] duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/25 disabled:pointer-events-none disabled:opacity-45 select-none cursor-pointer active:scale-[0.97] shrink-0';

  const variants = {
    default: 'bg-primary text-primary-foreground shadow-low hover:bg-primary-pressed',
    destructive: 'bg-destructive-soft text-destructive hover:bg-destructive/15',
    outline: 'border border-border bg-card text-foreground hover:bg-muted',
    secondary: 'bg-tint text-primary hover:bg-accent',
    success: 'bg-success text-success-foreground shadow-low hover:bg-success/90',
    ghost: 'text-foreground hover:bg-muted',
    link: 'text-primary underline-offset-4 hover:underline',
  };

  const sizes = {
    default: 'min-h-12 px-4 py-2',
    sm: 'h-10 px-3.5 text-sm',
    lg: 'min-h-[52px] rounded-2xl px-5 text-base',
    icon: 'h-11 w-11 rounded-full p-0',
  };

  return cn(base, variants[variant], sizes[size], className);
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'default',
      size = 'default',
      isLoading = false,
      leftIcon,
      rightIcon,
      children,
      disabled,
      type = 'button',
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        className={buttonVariants({ variant, size, className })}
        disabled={disabled || isLoading}
        {...props}
      >
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
        ) : (
          leftIcon && (
            <span className="inline-flex items-center justify-center shrink-0">{leftIcon}</span>
          )
        )}
        {children}
        {!isLoading && rightIcon && (
          <span className="inline-flex items-center justify-center shrink-0">{rightIcon}</span>
        )}
      </button>
    );
  }
);
Button.displayName = 'Button';
