'use client';

import {
  CURRENCIES,
  type Currency,
  isCurrency,
  isLocale,
  LOCALE_LABELS,
  LOCALES,
  type Locale,
} from '@digimart/shared';
import { cn } from '@digimart/ui';
import { Globe } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

const SYMBOLS: Record<Currency, string> = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'د.إ' };

/**
 * Language and display-currency pickers (ADR-0023). A choice is saved in a cookie by
 * `/api/preferences`, then the page is refreshed so server components re-render.
 */
export function Preferences({ currency, className }: { currency: Currency; className?: string }) {
  const t = useTranslations('Common');
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  async function save(change: { locale?: Locale; currency?: Currency }) {
    setFailed(false);
    try {
      const response = await fetch('/api/preferences', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(change),
      });
      if (!response.ok) throw new Error('rejected');
      startTransition(() => router.refresh());
    } catch {
      setFailed(true);
    }
  }

  const select =
    'rounded-control border border-shadow-dark bg-surface px-2 py-1 text-xs text-navy focus-visible:outline-2 focus-visible:outline-brand';

  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)} aria-busy={pending}>
      <label className="inline-flex items-center gap-1.5">
        <Globe aria-hidden="true" className="size-3.5" />
        <span className="sr-only">{t('language')}</span>
        <select
          className={select}
          value={isLocale(locale) ? locale : 'en'}
          onChange={(event) => {
            if (isLocale(event.target.value)) void save({ locale: event.target.value });
          }}
        >
          {LOCALES.map((code) => (
            <option key={code} value={code} lang={code}>
              {LOCALE_LABELS[code]}
            </option>
          ))}
        </select>
      </label>
      <label className="inline-flex items-center gap-1.5">
        <span className="sr-only">{t('currency')}</span>
        <select
          className={select}
          value={currency}
          title={t('currencyNote')}
          onChange={(event) => {
            if (isCurrency(event.target.value)) void save({ currency: event.target.value });
          }}
        >
          {CURRENCIES.map((code) => (
            <option key={code} value={code}>
              {SYMBOLS[code]} {code}
            </option>
          ))}
        </select>
      </label>
      {failed ? (
        <span role="alert" className="text-danger-strong">
          !
        </span>
      ) : null}
    </div>
  );
}
