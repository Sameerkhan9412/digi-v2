import { cn } from '@digimart/ui';
import { CheckCircle2, Circle } from 'lucide-react';
import Link from 'next/link';

export interface Completeness {
  percent: number;
  missing: { key: string; label: string }[];
}

/**
 * Profile-completion meter (weights shared with the API: `profileCompleteness` in
 * @digimart/shared). Works in server and client components.
 */
export function CompletenessMeter({
  completeness,
  fixHref,
  compact = false,
  className,
}: {
  completeness: Completeness;
  /** Where "complete your profile" links go (omit inside the editor itself). */
  fixHref?: string;
  compact?: boolean;
  className?: string;
}) {
  const { percent, missing } = completeness;
  const tone =
    percent >= 80 ? 'bg-brand-strong' : percent >= 50 ? 'bg-warning' : 'bg-accent-strong';
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-semibold">Profile completeness</span>
        <span className="font-heading text-xl font-semibold">{percent}%</span>
      </div>
      <div
        role="meter"
        aria-label="Profile completeness"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-3 overflow-hidden rounded-full shadow-neu-inset"
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-300', tone)}
          style={{ width: `${percent}%` }}
        />
      </div>
      {missing.length > 0 ? (
        <>
          <p className="text-sm text-muted">
            Complete profiles get more enquiries. {compact ? 'Still missing:' : 'Add:'}
          </p>
          <ul className={cn('grid gap-1.5 text-sm', compact ? '' : 'sm:grid-cols-2')}>
            {missing.slice(0, compact ? 4 : missing.length).map((item) => (
              <li key={item.key} className="flex items-center gap-2 text-teal">
                <Circle aria-hidden="true" className="size-3.5" />
                {item.label}
              </li>
            ))}
          </ul>
          {fixHref ? (
            <Link
              href={fixHref}
              className="text-sm font-semibold text-brand-strong hover:underline"
            >
              Complete your profile →
            </Link>
          ) : null}
        </>
      ) : (
        <p className="flex items-center gap-2 text-sm text-brand-strong">
          <CheckCircle2 aria-hidden="true" className="size-4" />
          Your profile is complete.
        </p>
      )}
    </div>
  );
}
