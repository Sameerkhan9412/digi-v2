import { Loader2 } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../cn';

export type ButtonVariant =
  'neutral' | 'primary' | 'accent' | 'accent-outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const base =
  'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-control font-medium ' +
  'transition-[box-shadow,transform,background-color,color] duration-200 ease-neu ' +
  'disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none disabled:translate-y-0';

/** Raised at rest, lifts on hover, presses into an inset on click (ADR-0006 colours). */
const lift =
  'shadow-neu-raised-sm hover:-translate-y-px hover:shadow-neu-raised active:translate-y-0 active:shadow-neu-inset';

const variants: Record<ButtonVariant, string> = {
  neutral: `bg-surface text-navy ${lift}`,
  /** Solid green: primary actions. White on brand-strong = 5.4:1. */
  primary: `bg-brand-strong text-white ${lift}`,
  /** Solid orange: main CTAs (Post Requirement, Get Best Price). White on accent-strong = 5.5:1. */
  accent: `bg-accent-strong text-white ${lift}`,
  'accent-outline': `border-2 border-accent-strong bg-surface text-accent-strong ${lift}`,
  ghost: 'bg-transparent text-teal hover:bg-shadow-dark/40 active:shadow-neu-inset',
  danger: `bg-danger-strong text-white ${lift}`,
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-sm',
  md: 'h-11 px-5 text-[15px]',
  lg: 'h-13 px-7 text-base',
};

export interface ButtonStyleOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
}

/** Button classes for links styled as buttons, e.g. `<Link className={buttonClasses({ variant: 'accent' })}>`. */
export function buttonClasses({
  variant = 'neutral',
  size = 'md',
  fullWidth,
  className,
}: ButtonStyleOptions = {}): string {
  return cn(base, variants[variant], sizes[size], fullWidth && 'w-full', className);
}

export interface ButtonProps
  extends ComponentProps<'button'>, Omit<ButtonStyleOptions, 'className'> {
  loading?: boolean;
  /** Announced to screen readers while loading, e.g. "Sending code". */
  loadingLabel?: string;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

export function Button({
  variant,
  size,
  fullWidth,
  loading = false,
  loadingLabel,
  leftIcon,
  rightIcon,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses({ variant, size, fullWidth, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : leftIcon}
      <span>{children}</span>
      {loading && loadingLabel ? <span className="sr-only">{loadingLabel}</span> : null}
      {!loading && rightIcon}
    </button>
  );
}
