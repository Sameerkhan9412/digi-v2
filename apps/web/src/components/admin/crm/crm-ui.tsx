import { Badge, type BadgeVariant } from '@digimart/ui';

const TEMPERATURES: Record<string, { label: string; className: string }> = {
  SUPER_HOT: { label: 'Super hot', className: 'bg-danger text-white' },
  HOT: { label: 'Hot', className: 'bg-warning text-navy' },
  WARM: { label: 'Warm', className: 'bg-surface text-navy ring-2 ring-warning' },
  COLD: { label: 'Cold', className: 'bg-surface text-teal shadow-neu-raised-sm' },
  UNSCORED: { label: 'Unscored', className: 'bg-surface text-muted shadow-neu-raised-sm' },
};

/** Colour-coded lead temperature. The label is always text, never colour alone. */
export function TemperatureBadge({ temperature }: { temperature: string }) {
  const entry = TEMPERATURES[temperature] ?? {
    label: temperature,
    className: 'bg-surface text-teal shadow-neu-raised-sm',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${entry.className}`}
    >
      {entry.label}
    </span>
  );
}

const STATUSES: Record<string, { label: string; variant: BadgeVariant }> = {
  NEW: { label: 'New', variant: 'warning' },
  CONTACTED: { label: 'Contacted', variant: 'neutral' },
  INTERESTED: { label: 'Interested', variant: 'success' },
  FOLLOW_UP: { label: 'Follow-up', variant: 'neutral' },
  PAYMENT_PENDING: { label: 'Payment pending', variant: 'warning' },
  CONVERTED: { label: 'Converted', variant: 'success' },
  LOST: { label: 'Lost', variant: 'danger' },
  DO_NOT_CONTACT: { label: 'Do not contact', variant: 'danger' },
};

export function LeadStatusBadge({ status }: { status: string }) {
  const entry = STATUSES[status] ?? { label: status, variant: 'neutral' as const };
  return <Badge variant={entry.variant}>{entry.label}</Badge>;
}

export interface BarPoint {
  day: string;
  count: number;
}

/**
 * A small accessible bar chart: one bar per day, the figures also available as a table for
 * screen readers. Plain SVG, no chart library.
 */
export function DayBars({
  title,
  points,
  format = (n: number) => String(n),
}: {
  title: string;
  points: BarPoint[];
  format?: (value: number) => string;
}) {
  const max = Math.max(1, ...points.map((p) => p.count));
  const total = points.reduce((sum, p) => sum + p.count, 0);
  const width = 300;
  const height = 80;
  const gap = 2;
  const barWidth = (width - gap * (points.length - 1)) / Math.max(1, points.length);
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="font-semibold text-navy">{title}</span>
        <span className="text-sm text-teal">{format(total)} in 30 days</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${title}: ${format(total)} in the last 30 days`}
        className="h-24 w-full"
        preserveAspectRatio="none"
      >
        {points.map((point, index) => {
          const h = point.count === 0 ? 1 : Math.max(2, (point.count / max) * (height - 4));
          return (
            <rect
              key={point.day}
              x={index * (barWidth + gap)}
              y={height - h}
              width={barWidth}
              height={h}
              rx={1.5}
              className={point.count === 0 ? 'fill-edge' : 'fill-brand'}
            >
              <title>{`${point.day}: ${format(point.count)}`}</title>
            </rect>
          );
        })}
      </svg>
      <div className="flex justify-between text-xs text-muted">
        <span>{points[0]?.day.slice(5)}</span>
        <span>{points[points.length - 1]?.day.slice(5)}</span>
      </div>
      <details className="text-xs text-muted">
        <summary className="cursor-pointer">Show the figures</summary>
        <ul className="mt-1 grid grid-cols-2 gap-x-4 sm:grid-cols-3">
          {points
            .filter((p) => p.count > 0)
            .map((p) => (
              <li key={p.day}>
                {p.day}: {format(p.count)}
              </li>
            ))}
        </ul>
      </details>
    </figure>
  );
}
