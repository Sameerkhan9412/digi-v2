'use client';

import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';

export interface DailyBarPoint {
  /** "2026-11-14" (IST day). */
  date: string;
  value: number;
}

const W = 600;
const H = 150;
const PAD = { top: 12, right: 8, bottom: 22, left: 34 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

const n = (value: number) => new Intl.NumberFormat('en-IN').format(value);
const day = (iso: string, withWeekday = false) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(withWeekday ? { weekday: 'short' } : {}),
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));

/** A "nice" axis maximum: 1, 2 or 5 × 10^k, at least the data maximum. */
function niceMax(max: number): number {
  if (max <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 5, 10]) if (step * power >= max) return step * power;
  return 10 * power;
}

/**
 * One metric per day as thin bars (single series in the brand green, so the title names it and
 * no legend is needed). Hover or arrow keys show the day's value; the numbers are also in the
 * table under the charts. One y-axis, starting at zero.
 */
export function DailyBars({ title, points }: { title: string; points: DailyBarPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const titleId = useId();
  const max = niceMax(Math.max(0, ...points.map((p) => p.value)));
  const slot = PLOT_W / Math.max(points.length, 1);
  const gap = points.length > 45 ? 1 : 2; // a 2px surface gap between bars (1px at 90 days)
  const barW = Math.max(slot - gap, 1);
  const y = (value: number) => PAD.top + PLOT_H - (value / max) * PLOT_H;
  const point = active !== null ? points[active] : undefined;

  const fromPointer = (event: PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * PLOT_W;
    setActive(Math.min(points.length - 1, Math.max(0, Math.floor(x / slot))));
  };
  const onKey = (event: KeyboardEvent<SVGSVGElement>) => {
    const last = points.length - 1;
    const current = active ?? last;
    const next =
      event.key === 'ArrowLeft'
        ? Math.max(0, current - 1)
        : event.key === 'ArrowRight'
          ? Math.min(last, current + 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
  };

  const ticks = [0, max / 2, max];
  const labelDays = [0, Math.floor((points.length - 1) / 2), points.length - 1];

  return (
    <figure className="flex flex-col gap-2 rounded-card bg-surface p-4 shadow-neu-raised-sm">
      <figcaption id={titleId} className="flex items-baseline justify-between gap-2">
        <span className="font-semibold text-navy">{title}</span>
        <span className="min-h-5 text-sm text-teal" aria-live="polite">
          {point ? (
            <>
              <span className="font-semibold text-navy">{n(point.value)}</span> on{' '}
              {day(point.date, true)}
            </>
          ) : (
            <span className="text-muted">Hover or use arrow keys</span>
          )}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        role="img"
        aria-labelledby={titleId}
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => setActive(null)}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(tick)}
              y2={y(tick)}
              stroke="var(--color-shadow-dark, #C5D0D6)"
              strokeWidth={1}
            />
            <text
              x={PAD.left - 6}
              y={y(tick)}
              dy="0.32em"
              textAnchor="end"
              className="fill-muted text-[11px]"
            >
              {n(tick)}
            </text>
          </g>
        ))}
        {points.map((p, i) => {
          const top = y(p.value);
          const height = PAD.top + PLOT_H - top;
          const x = PAD.left + i * slot + gap / 2;
          const r = Math.min(4, barW / 2, height);
          // Rounded data-end, square at the baseline.
          return height > 0 ? (
            <path
              key={p.date}
              d={`M${x},${top + height}V${top + r}q0,-${r} ${r},-${r}h${barW - 2 * r}q${r},0 ${r},${r}V${top + height}Z`}
              className={active === null || active === i ? 'fill-brand' : 'fill-brand/45'}
            />
          ) : null;
        })}
        {point && active !== null ? (
          <line
            x1={PAD.left + active * slot + slot / 2}
            x2={PAD.left + active * slot + slot / 2}
            y1={PAD.top}
            y2={PAD.top + PLOT_H}
            stroke="currentColor"
            className="text-navy/30"
            strokeWidth={1}
            pointerEvents="none"
          />
        ) : null}
        {labelDays.map((index, k) => {
          const p = points[index];
          if (!p) return null;
          return (
            <text
              key={`${p.date}-${k}`}
              x={PAD.left + index * slot + slot / 2}
              y={H - 6}
              textAnchor={k === 0 ? 'start' : k === 2 ? 'end' : 'middle'}
              className="fill-muted text-[11px]"
            >
              {day(p.date)}
            </text>
          );
        })}
        {/* Hit area larger than the bars: the whole plot. */}
        <rect
          x={PAD.left}
          y={PAD.top}
          width={PLOT_W}
          height={PLOT_H}
          fill="transparent"
          onPointerMove={fromPointer}
          onPointerDown={fromPointer}
          onPointerLeave={() => setActive(null)}
        />
      </svg>
    </figure>
  );
}
