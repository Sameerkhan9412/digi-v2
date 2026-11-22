import {
  Award,
  BadgeCheck,
  Crown,
  Gem,
  Globe2,
  Inbox,
  Medal,
  ShieldCheck,
  Star,
} from 'lucide-react';
import type { ComponentProps, ElementType, ReactNode } from 'react';
import { cn } from '../cn';

/* ───────────── Card ───────────── */

export type Elevation = 'raised' | 'raised-sm' | 'inset' | 'flat';

const elevations: Record<Elevation, string> = {
  raised: 'shadow-neu-raised',
  'raised-sm': 'shadow-neu-raised-sm',
  inset: 'shadow-neu-inset',
  flat: 'shadow-none border border-shadow-dark',
};

const paddings = { none: '', sm: 'p-3', md: 'p-5', lg: 'p-6 sm:p-8' } as const;

export type CardProps<T extends ElementType = 'div'> = {
  as?: T;
  elevation?: Elevation;
  padding?: keyof typeof paddings;
  /** Lift on hover: for cards that are links. */
  interactive?: boolean;
} & Omit<ComponentProps<T>, 'as'>;

export function Card<T extends ElementType = 'div'>({
  as,
  elevation = 'raised',
  padding = 'md',
  interactive = false,
  className,
  ...props
}: CardProps<T>) {
  const Component: ElementType = as ?? 'div';
  return (
    <Component
      className={cn(
        'rounded-card bg-surface',
        elevations[elevation],
        paddings[padding],
        interactive &&
          'transition-[box-shadow,transform] duration-200 ease-neu hover:-translate-y-0.5 hover:shadow-neu-raised-lg',
        className,
      )}
      {...props}
    />
  );
}

/* ───────────── Badge ───────────── */

export type BadgeVariant =
  | 'verified'
  | 'gst'
  | 'exporter'
  | 'premium'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'neutral'
  | 'success'
  | 'warning'
  | 'danger';

const badgeStyles: Record<BadgeVariant, string> = {
  verified: 'bg-surface text-brand-strong shadow-neu-raised-sm',
  gst: 'bg-surface text-teal shadow-neu-raised-sm',
  exporter: 'bg-surface text-teal shadow-neu-raised-sm',
  premium: 'bg-accent-strong text-white',
  /** Plan badges (ADR-0015), contrast tested in tokens.test.ts. Navy on surface: 10.3:1. */
  silver: 'border border-edge bg-surface text-navy shadow-neu-raised-sm',
  /** Navy on warning: 5.6:1. */
  gold: 'bg-warning text-navy',
  /** White on navy: 12.1:1. */
  platinum: 'bg-navy text-white',
  neutral: 'bg-surface text-navy shadow-neu-raised-sm',
  success: 'bg-brand-strong text-white',
  warning: 'bg-warning text-navy',
  danger: 'bg-danger-strong text-white',
};

const badgeIcons: Partial<Record<BadgeVariant, ReactNode>> = {
  verified: <BadgeCheck aria-hidden="true" className="size-3.5" />,
  gst: <ShieldCheck aria-hidden="true" className="size-3.5" />,
  exporter: <Globe2 aria-hidden="true" className="size-3.5" />,
  premium: <Crown aria-hidden="true" className="size-3.5" />,
  silver: <Medal aria-hidden="true" className="size-3.5" />,
  gold: <Award aria-hidden="true" className="size-3.5" />,
  platinum: <Gem aria-hidden="true" className="size-3.5" />,
};

const badgeLabels: Partial<Record<BadgeVariant, string>> = {
  verified: 'Verified',
  gst: 'GST',
  exporter: 'Exporter',
  premium: 'Premium',
  silver: 'Silver',
  gold: 'Gold',
  platinum: 'Platinum',
};

/** A seller's paid plan, shown as a Silver, Gold or Platinum badge. */
export interface PlanBadgeValue {
  tier: number;
  name: string;
}

export const planBadgeVariant = (tier: number): BadgeVariant =>
  tier >= 3 ? 'platinum' : tier >= 2 ? 'gold' : 'silver';

/** Plan badge: tier colour and icon, the plan's own name, and a screen-reader hint. */
export function PlanBadge({ plan, className }: { plan: PlanBadgeValue; className?: string }) {
  return (
    <Badge variant={planBadgeVariant(plan.tier)} className={className}>
      {plan.name}
      <span className="sr-only"> member</span>
    </Badge>
  );
}

export interface BadgeProps {
  variant?: BadgeVariant;
  /** Defaults to "Verified", "GST", "Exporter" or "Premium" for those variants. */
  children?: ReactNode;
  className?: string;
}

export function Badge({ variant = 'neutral', children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold',
        badgeStyles[variant],
        className,
      )}
    >
      {badgeIcons[variant]}
      {children ?? badgeLabels[variant]}
    </span>
  );
}

/* ───────────── Rating (display) ───────────── */

export interface RatingProps {
  value: number;
  max?: number;
  /** Number of reviews, shown after the stars. */
  count?: number;
  size?: 'sm' | 'md';
  showValue?: boolean;
  className?: string;
}

/** Read-only stars with partial fill. Filled stars use accent-strong (4.7:1 on surface). */
export function Rating({
  value,
  max = 5,
  count,
  size = 'md',
  showValue = false,
  className,
}: RatingProps) {
  const clamped = Math.max(0, Math.min(max, value));
  const starSize = size === 'sm' ? 'size-3.5' : 'size-4.5';
  const label = `Rated ${clamped.toFixed(1)} out of ${max}${count !== undefined ? ` from ${count} reviews` : ''}`;
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <span role="img" aria-label={label} className="relative inline-flex">
        <span className="flex text-shadow-dark" aria-hidden="true">
          {Array.from({ length: max }, (_, i) => (
            <Star key={i} className={cn(starSize, 'fill-current')} />
          ))}
        </span>
        <span
          className="absolute inset-0 flex overflow-hidden text-accent-strong"
          style={{ width: `${(clamped / max) * 100}%` }}
          aria-hidden="true"
        >
          {Array.from({ length: max }, (_, i) => (
            <Star key={i} className={cn(starSize, 'shrink-0 fill-current')} />
          ))}
        </span>
      </span>
      {showValue ? (
        <span aria-hidden="true" className="text-sm font-semibold text-navy">
          {clamped.toFixed(1)}
        </span>
      ) : null}
      {count !== undefined ? (
        <span aria-hidden="true" className="text-sm text-muted">
          ({count})
        </span>
      ) : null}
    </span>
  );
}

/* ───────────── Skeleton ───────────── */

export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'block animate-shimmer rounded-control bg-[length:200%_100%]',
        'bg-[linear-gradient(90deg,var(--color-shadow-dark)_0%,var(--color-surface)_50%,var(--color-shadow-dark)_100%)]',
        className,
      )}
    />
  );
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('flex flex-col gap-2', className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn('h-3.5', i === lines - 1 ? 'w-3/5' : 'w-full')} />
      ))}
    </span>
  );
}

/** Wrap skeletons in this so screen readers hear one "Loading…" instead of nothing. */
export function LoadingRegion({
  label = 'Loading…',
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/* ───────────── Empty state ───────────── */

export interface EmptyStateProps {
  title: string;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, icon, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 rounded-card px-6 py-12 text-center shadow-neu-inset',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="flex size-14 items-center justify-center rounded-full bg-surface text-teal shadow-neu-raised-sm [&>svg]:size-6"
      >
        {icon ?? <Inbox />}
      </span>
      <h3 className="text-lg font-semibold text-navy">{title}</h3>
      {description ? <p className="max-w-md text-muted">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/* ───────────── Avatar ───────────── */

export interface AvatarProps {
  name?: string | null;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function initialsOf(name?: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

const avatarSizes = { sm: 'size-8 text-xs', md: 'size-10 text-sm', lg: 'size-16 text-lg' } as const;

export function Avatar({ name, src, size = 'md', className }: AvatarProps) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface font-semibold text-teal shadow-neu-raised-sm',
        avatarSizes[size],
        className,
      )}
    >
      {src ? (
        <img
          src={src}
          alt={name ? `${name}` : ''}
          className="size-full object-cover"
          referrerPolicy="no-referrer"
        />
      ) : (
        <span aria-hidden={name ? undefined : true}>{initialsOf(name)}</span>
      )}
    </span>
  );
}

/* ───────────── Stat tile ───────────── */

export interface StatTileProps {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  hint?: ReactNode;
  className?: string;
}

export function StatTile({ label, value, icon, hint, className }: StatTileProps) {
  return (
    <div
      className={cn(
        'flex items-center gap-4 rounded-card bg-surface p-5 shadow-neu-raised-sm',
        className,
      )}
    >
      {icon ? (
        <span
          aria-hidden="true"
          className="flex size-12 shrink-0 items-center justify-center rounded-full text-brand-strong shadow-neu-inset [&>svg]:size-6"
        >
          {icon}
        </span>
      ) : null}
      <div className="flex flex-col">
        <span className="font-heading text-2xl font-semibold text-navy">{value}</span>
        <span className="text-sm text-muted">{label}</span>
        {hint ? <span className="text-xs text-teal">{hint}</span> : null}
      </div>
    </div>
  );
}

/* ───────────── Table (flat: dense data stays readable) ───────────── */

export function Table({
  className,
  caption,
  children,
}: {
  className?: string;
  caption?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'relative w-full overflow-x-auto rounded-card border border-shadow-dark',
        className,
      )}
    >
      <table className="w-full border-collapse text-left text-sm">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        {children}
      </table>
    </div>
  );
}

export function THead({ children }: { children: ReactNode }) {
  return (
    <thead className="bg-shadow-dark/30 text-xs uppercase tracking-wide text-teal">
      {children}
    </thead>
  );
}

export function TBody({ children }: { children: ReactNode }) {
  return <tbody className="divide-y divide-shadow-dark">{children}</tbody>;
}

export function Th({ children, className, ...props }: ComponentProps<'th'>) {
  return (
    <th scope="col" className={cn('px-4 py-3 font-semibold', className)} {...props}>
      {children}
    </th>
  );
}

export function Td({ children, className, ...props }: ComponentProps<'td'>) {
  return (
    <td className={cn('px-4 py-3 align-top text-navy', className)} {...props}>
      {children}
    </td>
  );
}

/* ───────────── Stepper ───────────── */

export interface StepperProps {
  steps: { label: string; description?: string }[];
  /** Zero-based index of the current step. */
  current: number;
  className?: string;
}

export function Stepper({ steps, current, className }: StepperProps) {
  return (
    <ol className={cn('flex w-full items-start gap-2', className)}>
      {steps.map((step, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'upcoming';
        return (
          <li
            key={step.label}
            aria-current={state === 'current' ? 'step' : undefined}
            className="flex flex-1 flex-col items-center gap-2 text-center"
          >
            <span
              className={cn(
                'flex size-9 items-center justify-center rounded-full text-sm font-semibold',
                state === 'done' && 'bg-brand-strong text-white shadow-neu-raised-sm',
                state === 'current' &&
                  'bg-surface text-brand-strong shadow-neu-raised ring-2 ring-brand',
                state === 'upcoming' && 'bg-surface text-muted shadow-neu-inset',
              )}
            >
              {index + 1}
              <span className="sr-only">
                {state === 'done' ? ' (completed)' : state === 'current' ? ' (current step)' : ''}
              </span>
            </span>
            <span
              className={cn(
                'text-xs font-medium sm:text-sm',
                state === 'upcoming' ? 'text-muted' : 'text-navy',
              )}
            >
              {step.label}
            </span>
            {step.description ? (
              <span className="hidden text-xs text-muted sm:block">{step.description}</span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
