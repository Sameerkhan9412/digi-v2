import { APP_NAME, APP_TAGLINE } from '@digimart/shared';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { type ReactNode, Suspense } from 'react';
import { RouteProgress } from '@/components/loading/route-progress';
import { Providers } from './providers';
import './globals.css';

// Fonts are bundled (src/fonts, SIL OFL) so builds never depend on fetching Google Fonts.
const inter = localFont({
  src: '../fonts/Inter-latin.woff2',
  weight: '100 900',
  variable: '--font-inter',
  display: 'swap',
});
// Hindi text (ADR-0023). The browser fetches this file only when a page uses Devanagari.
const devanagari = localFont({
  src: '../fonts/NotoSansDevanagari-devanagari.woff2',
  weight: '100 900',
  variable: '--font-devanagari',
  display: 'swap',
});
const poppins = localFont({
  src: [
    { path: '../fonts/Poppins-500-latin.woff2', weight: '500', style: 'normal' },
    { path: '../fonts/Poppins-600-latin.woff2', weight: '600', style: 'normal' },
    { path: '../fonts/Poppins-700-latin.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-poppins',
  display: 'swap',
});

const description =
  'Find verified manufacturers, exporters and suppliers across India. Post your requirement and get quotes.';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
  title: { default: `${APP_NAME} | ${APP_TAGLINE}`, template: `%s | ${APP_NAME}` },
  description,
  applicationName: APP_NAME,
  openGraph: { type: 'website', siteName: APP_NAME, locale: 'en_IN', description },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  themeColor: '#E8EEF1',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [locale, t] = await Promise.all([getLocale(), getTranslations('Common')]);
  return (
    <html
      lang={locale === 'hi' ? 'hi-IN' : 'en-IN'}
      className={`${inter.variable} ${poppins.variable} ${devanagari.variable}`}
    >
      <body className="min-h-dvh bg-surface text-navy">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-control focus:bg-brand-strong focus:px-4 focus:py-2 focus:text-white"
        >
          {t('skipToContent')}
        </a>
        <NextIntlClientProvider>
          <Providers>
            <Suspense fallback={null}>
              <RouteProgress />
            </Suspense>
            {children}
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
