import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-xl flex-col items-center gap-6 px-4 py-24 text-center">
      <p className="font-heading text-6xl font-bold text-teal">404</p>
      <h1 className="text-2xl font-semibold">We couldn&apos;t find that page</h1>
      <p className="text-muted">The link may be broken or the page may have moved.</p>
      <Link
        href="/"
        className="rounded-control bg-brand-strong px-5 py-2.5 font-medium text-white shadow-neu-raised-sm transition-shadow duration-200 ease-neu hover:shadow-neu-raised"
      >
        Go to homepage
      </Link>
    </main>
  );
}
