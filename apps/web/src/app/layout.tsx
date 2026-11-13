import { APP_NAME, APP_TAGLINE } from '@digimart/shared';
import type { Metadata, Viewport } from 'next';
import { Inter, Noto_Sans_Devanagari, Poppins } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Providers } from './providers';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
// Hindi text (ADR-0023). The browser fetches this subset only when a page uses Devanagari.
const devanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-devanagari',
  display: 'swap',
});
const poppins = Poppins({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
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
          <Providers>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
