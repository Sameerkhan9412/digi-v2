import { type Currency } from '@digimart/shared';
import { Smartphone } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Preferences } from './preferences';

/** Thin flat strip above the navbar: language and currency pickers, and the app link (Later). */
export async function TopStrip({ currency }: { currency: Currency }) {
  const t = await getTranslations('Nav');
  return (
    <div className="hidden border-b border-shadow-dark text-xs text-navy md:block">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-1.5 lg:px-6">
        <p>{t('tagline')}</p>
        <div className="flex items-center gap-5 text-teal">
          <Preferences currency={currency} />
          <span className="inline-flex items-center gap-1.5">
            <Smartphone aria-hidden="true" className="size-3.5" />
            {t('androidSoon')}
          </span>
        </div>
      </div>
    </div>
  );
}
