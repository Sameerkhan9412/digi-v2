'use client';

import { cn } from '@digimart/ui';
import { Building2, ChevronDown, LayoutGrid, MapPin, Package, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { SEARCH_TYPES } from './site-nav';

interface Suggestion {
  kind: 'product' | 'category' | 'company';
  label: string;
  detail?: string;
  href: string;
}

interface SuggestResponse {
  data: {
    products: { name: string; slug: string }[];
    categories: { name: string; slug: string }[];
    companies: { name: string; slug: string; city: string }[];
  };
}

const ICONS = { product: Package, category: LayoutGrid, company: Building2 } as const;
const KIND_LABEL = { product: 'Product', category: 'Category', company: 'Company' } as const;

/**
 * Pill search bar: type dropdown, query with autocomplete (after 2 characters), optional
 * city. A plain GET form to /search, so it works before JavaScript loads. The query box is
 * an ARIA combobox: arrows move through suggestions, Enter opens one, Esc closes the list.
 */
export function NavbarSearch({
  className,
  showCity = true,
  autoFocus = false,
  apiUrl,
}: {
  className?: string;
  showCity?: boolean;
  autoFocus?: boolean;
  /** Public API origin for suggestions; omit to disable autocomplete. */
  apiUrl?: string;
}) {
  const t = useTranslations('Nav');
  const id = useId();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const rootRef = useRef<HTMLFormElement>(null);
  const listId = `${id}-suggestions`;

  useEffect(() => {
    const q = query.trim();
    if (!apiUrl || q.length < 2) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`${apiUrl}/api/v1/search/suggest?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
      })
        .then((response) => (response.ok ? (response.json() as Promise<SuggestResponse>) : null))
        .then((body) => {
          if (!body) return;
          const next: Suggestion[] = [
            ...body.data.categories.map((c) => ({
              kind: 'category' as const,
              label: c.name,
              href: `/category/${c.slug}`,
            })),
            ...body.data.products.map((p) => ({
              kind: 'product' as const,
              label: p.name,
              href: `/product/${p.slug}`,
            })),
            ...body.data.companies.map((c) => ({
              kind: 'company' as const,
              label: c.name,
              detail: c.city,
              href: `/company/${c.slug}`,
            })),
          ];
          setSuggestions(next);
          setActive(-1);
          setOpen(next.length > 0);
        })
        .catch(() => undefined);
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, apiUrl]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!open || suggestions.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((i) => (i + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      const suggestion = suggestions[active];
      if (suggestion) {
        setOpen(false);
        router.push(suggestion.href);
      }
    }
  };

  return (
    <form
      ref={rootRef}
      action="/search"
      method="get"
      role="search"
      aria-label={t('searchAria')}
      className={cn('relative w-full', className)}
    >
      <div className="flex h-12 w-full items-center rounded-full border border-edge bg-surface shadow-neu-inset">
        <label htmlFor={`${id}-type`} className="sr-only">
          Search in
        </label>
        <div className="relative h-full shrink-0">
          <select
            id={`${id}-type`}
            name="type"
            defaultValue="products"
            className="h-full appearance-none rounded-l-full bg-transparent pl-4 pr-8 text-sm font-medium text-teal"
          >
            {SEARCH_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {t(type.labelKey)}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-teal"
          />
        </div>
        <span aria-hidden="true" className="h-6 w-px shrink-0 bg-edge/60" />
        <label htmlFor={`${id}-q`} className="sr-only">
          Search for products, suppliers or buy leads
        </label>
        <input
          id={`${id}-q`}
          name="q"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          required
          minLength={2}
          maxLength={120}
          autoFocus={autoFocus}
          enterKeyHint="search"
          placeholder={t('searchPlaceholder')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => setOpen(suggestions.length > 0)}
          onKeyDown={onKeyDown}
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-[15px] text-navy placeholder:text-muted"
        />
        {showCity ? (
          <>
            <span aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-edge/60 xl:block" />
            <label htmlFor={`${id}-city`} className="sr-only">
              City (optional)
            </label>
            <div className="relative hidden h-full w-36 shrink-0 xl:block">
              <MapPin
                aria-hidden="true"
                className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-teal"
              />
              <input
                id={`${id}-city`}
                name="city"
                type="text"
                autoComplete="address-level2"
                placeholder={t('cityPlaceholder')}
                className="h-full w-full bg-transparent pl-8 pr-2 text-sm text-navy placeholder:text-muted"
              />
            </div>
          </>
        ) : null}
        <button
          type="submit"
          className="m-1 inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-brand-strong px-4 text-sm font-medium text-white shadow-neu-raised-sm transition-shadow duration-200 hover:shadow-neu-raised active:shadow-neu-inset"
        >
          <Search aria-hidden="true" className="size-4" />
          <span className="hidden sm:inline">Search</span>
          <span className="sr-only sm:hidden">Search</span>
        </button>
      </div>

      <ul
        id={listId}
        role="listbox"
        aria-label={t('suggestions')}
        hidden={!open}
        className="absolute inset-x-0 top-full z-50 mt-2 max-h-96 overflow-y-auto rounded-card bg-surface p-2 shadow-neu-raised"
      >
        {suggestions.map((suggestion, index) => {
          const Icon = ICONS[suggestion.kind];
          return (
            <li
              key={`${suggestion.kind}-${suggestion.href}`}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => {
                setOpen(false);
                router.push(suggestion.href);
              }}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-control px-3 py-2 text-sm',
                index === active
                  ? 'bg-shadow-dark/50 text-navy'
                  : 'text-navy hover:bg-shadow-dark/30',
              )}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0 text-teal" />
              <span className="flex-1 truncate">{suggestion.label}</span>
              <span className="shrink-0 text-xs text-muted">
                {suggestion.detail ?? KIND_LABEL[suggestion.kind]}
              </span>
            </li>
          );
        })}
      </ul>
    </form>
  );
}
