import type { Metadata } from 'next';
import { Showcase } from './showcase';

export function generateMetadata(): Metadata {
  return {
    title: 'Design system',
    description: 'Digimart 360 neumorphic design tokens and components.',
    alternates: { canonical: '/design-system' },
    robots: { index: false, follow: false },
  };
}

export default function DesignSystemPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 lg:px-6">
      <header className="mb-10 max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-wide text-brand-strong">
          packages/ui
        </p>
        <h1 className="mt-1 text-3xl font-semibold sm:text-4xl">Design system</h1>
        <p className="mt-3 text-teal">
          Soft neumorphism: controls are raised from, or pressed into, one continuous surface. Text
          and controls meet WCAG AA, primary actions are solid fills, inputs keep a visible border,
          and every focusable element shows a 2px brand focus ring. Dense data stays flat.
        </p>
      </header>
      <Showcase />
    </div>
  );
}
