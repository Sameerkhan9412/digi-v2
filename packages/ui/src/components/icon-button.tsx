import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../cn';

export interface IconButtonProps extends Omit<ComponentProps<'button'>, 'aria-label' | 'children'> {
  /** Accessible name. Required: icon-only buttons have no visible text. */
  label: string;
  icon: ReactNode;
  variant?: 'raised' | 'ghost';
  size?: 'sm' | 'md';
  /** Small count bubble, e.g. unread messages. Hidden when 0 or undefined. */
  badge?: number;
}

export function IconButton({
  label,
  icon,
  variant = 'raised',
  size = 'md',
  badge,
  className,
  type = 'button',
  ...props
}: IconButtonProps) {
  const showBadge = typeof badge === 'number' && badge > 0;
  return (
    <button
      type={type}
      aria-label={showBadge ? `${label} (${badge})` : label}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-full text-teal',
        'transition-[box-shadow,transform,background-color] duration-200 ease-neu disabled:opacity-60',
        size === 'md' ? 'size-11' : 'size-9',
        variant === 'raised'
          ? 'bg-surface shadow-neu-raised-sm hover:shadow-neu-raised active:shadow-neu-inset'
          : 'bg-transparent hover:bg-shadow-dark/40 active:shadow-neu-inset',
        className,
      )}
      {...props}
    >
      <span aria-hidden="true" className="[&>svg]:size-5">
        {icon}
      </span>
      {showBadge ? (
        <span
          aria-hidden="true"
          className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent-strong px-1 text-[11px] font-semibold leading-none text-white"
        >
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </button>
  );
}
