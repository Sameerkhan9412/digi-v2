'use client';

import { formatINR } from '@digimart/shared';
import { Badge, buttonClasses, Checkbox, cn, Rating } from '@digimart/ui';
import { Columns3 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Quotation } from '@/lib/account';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { MAX_COMPARE } from './constants';

/** Quote cards with "Compare" checkboxes (up to three) and a sticky compare bar. */
export function QuotePicker({ quotes }: { quotes: Quotation[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const full = selected.length >= MAX_COMPARE;
  const toggle = (id: string, on: boolean) =>
    setSelected((current) =>
      on ? [...current, id].slice(0, MAX_COMPARE) : current.filter((s) => s !== id),
    );

  return (
    <>
      <p className="text-sm text-muted" aria-live="polite">
        {selected.length === 0
          ? `Tick up to ${MAX_COMPARE} quotes to compare them side by side.`
          : `${selected.length} of ${MAX_COMPARE} selected for comparison.`}
      </p>
      <ul className="flex flex-col gap-4">
        {quotes.map((quote) => {
          const checked = selected.includes(quote.id);
          return (
            <li
              key={quote.id}
              className={cn(
                'flex flex-col gap-3 rounded-card bg-surface p-5 transition-shadow',
                checked ? 'shadow-neu-inset' : 'shadow-neu-raised-sm',
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {quote.company.name}
                    {quote.company.isVerified ? <Badge variant="verified" /> : null}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted">
                    {quote.company.city}
                    {quote.company.rating.count > 0 ? (
                      <Rating
                        value={quote.company.rating.average}
                        count={quote.company.rating.count}
                        size="sm"
                      />
                    ) : null}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-heading text-xl font-semibold">
                    {formatINR(quote.total, { paise: true })}
                  </p>
                  <p className="text-xs text-muted">incl. {quote.gstPercent}% GST</p>
                </div>
              </div>
              <p className="text-sm">
                {quote.items
                  .slice(0, 2)
                  .map((item) => `${item.name} × ${item.quantity} ${item.unit}`)
                  .join(' · ')}
                {quote.items.length > 2 ? ` · +${quote.items.length - 2} more` : ''}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-teal">
                <StatusBadge kind="quotation" status={quote.status} />
                {quote.deliveryDays !== null ? (
                  <span>Delivery in {quote.deliveryDays} days</span>
                ) : null}
                {quote.validTill ? (
                  quote.isExpired ? (
                    <Badge variant="danger">Expired</Badge>
                  ) : (
                    <span>Valid till {quote.validTill}</span>
                  )
                ) : null}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-shadow-dark pt-3">
                <Checkbox
                  label="Compare"
                  checked={checked}
                  disabled={!checked && full}
                  onChange={(event) => toggle(quote.id, event.target.checked)}
                />
                <Link
                  href={`/buyer/quotes/${quote.id}`}
                  className={buttonClasses({ size: 'sm', variant: 'primary' })}
                >
                  View quotation
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
      {selected.length > 0 ? (
        <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-card bg-surface p-4 shadow-neu-raised lg:bottom-4">
          <span className="text-sm font-medium">
            {selected.length} selected
            {selected.length < 2 ? ' · pick one more to compare' : ''}
          </span>
          <span className="flex gap-2">
            <button
              type="button"
              className={buttonClasses({ size: 'sm', variant: 'ghost' })}
              onClick={() => setSelected([])}
            >
              Clear
            </button>
            {selected.length >= 2 ? (
              <Link
                href={`/buyer/quotes/compare?ids=${selected.join(',')}`}
                className={buttonClasses({ size: 'sm', variant: 'accent' })}
              >
                <Columns3 aria-hidden="true" className="size-4" />
                Compare side by side
              </Link>
            ) : null}
          </span>
        </div>
      ) : null}
    </>
  );
}
