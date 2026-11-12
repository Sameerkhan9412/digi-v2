import { APP_TAGLINE } from '@digimart/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/layout/logo';

/** Focused layout for sign-in: logo, the form, and legal links. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5">
        <Logo priority />
        <Link href="/" className="text-sm font-medium text-teal hover:text-brand-strong">
          ← Back to marketplace
        </Link>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="flex flex-1 items-start justify-center px-4 pb-12 pt-4 outline-none sm:items-center"
      >
        {children}
      </main>
      <footer className="px-4 pb-6 text-center text-xs text-muted">
        {APP_TAGLINE} ·{' '}
        <Link href="/terms" className="underline hover:text-brand-strong">
          Terms
        </Link>{' '}
        ·{' '}
        <Link href="/privacy" className="underline hover:text-brand-strong">
          Privacy
        </Link>
      </footer>
    </div>
  );
}
