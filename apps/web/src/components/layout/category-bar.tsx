'use client';

import { cn } from '@digimart/ui';
import { ChevronDown, LayoutGrid } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { CategoryTree } from '@/lib/api';

/**
 * Horizontally scrollable top categories plus an "All Categories" mega-menu.
 * The mega-menu opens on hover (desktop) and on click/Enter (keyboard, touch); Esc closes it.
 */
export function CategoryBar({ categories }: { categories: CategoryTree }) {
  const t = useTranslations('Nav');
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (categories.length === 0) return null;

  const hoverOpen = () => {
    window.clearTimeout(closeTimer.current);
    setOpen(true);
  };
  const hoverClose = () => {
    closeTimer.current = window.setTimeout(() => setOpen(false), 150);
  };

  return (
    <nav aria-label={t('categories')} className="border-t border-shadow-dark/70">
      <div
        ref={rootRef}
        className="relative mx-auto flex max-w-7xl items-center gap-2 px-4 lg:px-6"
        onMouseLeave={hoverClose}
      >
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          onMouseEnter={hoverOpen}
          className="my-1.5 inline-flex shrink-0 items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold text-navy shadow-neu-raised-sm transition-shadow hover:shadow-neu-raised"
        >
          <LayoutGrid aria-hidden="true" className="size-4 text-brand-strong" />
          {t('allCategories')}
          <ChevronDown
            aria-hidden="true"
            className={cn('size-4 text-teal transition-transform', open && 'rotate-180')}
          />
        </button>

        <ul className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1.5 [scrollbar-width:none]">
          {categories.map((category) => (
            <li key={category.id} className="shrink-0">
              <Link
                href={`/category/${category.slug}`}
                className={cn(
                  'inline-block whitespace-nowrap rounded-full px-3 py-1.5 text-sm text-teal transition-colors hover:bg-shadow-dark/40 hover:text-navy',
                  pathname === `/category/${category.slug}` &&
                    'bg-surface text-navy shadow-neu-inset',
                )}
              >
                {category.name}
              </Link>
            </li>
          ))}
        </ul>

        <div
          id={panelId}
          hidden={!open}
          onMouseEnter={hoverOpen}
          className="absolute inset-x-4 top-full z-40 mt-1 max-h-[70dvh] overflow-y-auto rounded-card bg-surface p-6 shadow-neu-raised lg:inset-x-6"
        >
          <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {categories.map((category) => (
              <section key={category.id} aria-labelledby={`${panelId}-${category.id}`}>
                <h2 id={`${panelId}-${category.id}`} className="text-sm font-semibold">
                  <Link
                    href={`/category/${category.slug}`}
                    className="text-navy hover:text-brand-strong"
                  >
                    {category.name}
                  </Link>
                </h2>
                <ul className="mt-2 flex flex-col gap-1">
                  {category.children.slice(0, 8).map((child) => (
                    <li key={child.id}>
                      <Link
                        href={`/category/${child.slug}`}
                        className="text-sm text-teal hover:text-brand-strong hover:underline"
                      >
                        {child.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <div className="mt-6 border-t border-shadow-dark pt-4">
            <Link
              href="/categories"
              className="text-sm font-semibold text-brand-strong hover:underline"
            >
              View all categories →
            </Link>
          </div>
        </div>
      </div>
    </nav>
  );
}
