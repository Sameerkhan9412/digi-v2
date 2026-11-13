import { getTranslations } from 'next-intl/server';
import { WifiOff } from 'lucide-react';
import type { Metadata } from 'next';
import { RetryButton } from './retry-button';

export const metadata: Metadata = { title: 'Offline', robots: { index: false } };

/**
 * Shown by the service worker when a page cannot be fetched. It sits outside the marketplace
 * layout group on purpose: that shell calls the API, which is exactly what is unreachable.
 */
export default async function OfflinePage() {
  const t = await getTranslations('Offline');
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <WifiOff aria-hidden="true" className="size-12 text-teal" />
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-teal">{t('body')}</p>
      <RetryButton label={t('retry')} />
    </main>
  );
}
