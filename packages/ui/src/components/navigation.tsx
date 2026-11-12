'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  type ElementType,
  type KeyboardEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from 'react';
import { cn } from '../cn';
import { Button } from './button';

/* ───────────── Tabs ───────────── */

export interface TabItem {
  id: string;
  label: ReactNode;
  content?: ReactNode;
}

export interface TabsProps {
  tabs: TabItem[];
  /** Accessible name of the tab list. */
  label: string;
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  className?: string;
  /** Stretch tabs to fill the width (mobile). */
  fullWidth?: boolean;
}

/** Inset track with a raised active tab. Arrow keys move between tabs (automatic activation). */
export function Tabs({
  tabs,
  label,
  value,
  defaultValue,
  onChange,
  className,
  fullWidth,
}: TabsProps) {
  const baseId = useId();
  const [internal, setInternal] = useState(defaultValue ?? tabs[0]?.id);
  const active = value ?? internal;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (id: string) => {
    setInternal(id);
    onChange?.(id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((tab) => tab.id === active);
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    const tab = tabs[next];
    if (tab) {
      select(tab.id);
      refs.current[next]?.focus();
    }
  };

  const hasPanels = tabs.some((tab) => tab.content !== undefined);

  return (
    <div className={className}>
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        className={cn(
          'inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-surface p-1 shadow-neu-inset',
          fullWidth && 'flex w-full',
        )}
      >
        {tabs.map((tab, index) => {
          const selected = tab.id === active;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                refs.current[index] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={hasPanels ? `${baseId}-panel-${tab.id}` : undefined}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(tab.id)}
              className={cn(
                'whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-[box-shadow,color] duration-200 ease-neu',
                fullWidth && 'flex-1',
                selected
                  ? 'bg-surface text-navy shadow-neu-raised-sm'
                  : 'text-teal hover:text-navy',
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {hasPanels
        ? tabs.map((tab) => (
            <div
              key={tab.id}
              role="tabpanel"
              id={`${baseId}-panel-${tab.id}`}
              aria-labelledby={`${baseId}-tab-${tab.id}`}
              hidden={tab.id !== active}
              tabIndex={0}
              className="mt-4"
            >
              {tab.content}
            </div>
          ))
        : null}
    </div>
  );
}

/* ───────────── Pagination ───────────── */

export interface PaginationProps {
  page: number;
  pageCount: number;
  /** Server-rendered pagination: links (good for SEO). */
  hrefForPage?: (page: number) => string;
  /** Client pagination: buttons. */
  onPageChange?: (page: number) => void;
  linkComponent?: ElementType;
  className?: string;
}

/** 1 … 4 5 [6] 7 8 … 20 */
export function pageWindow(page: number, pageCount: number): (number | 'gap')[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const pages = new Set(
    [1, pageCount, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pageCount),
  );
  const sorted = [...pages].sort((a, b) => a - b);
  const result: (number | 'gap')[] = [];
  sorted.forEach((p, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && p - prev > 1) result.push('gap');
    result.push(p);
  });
  return result;
}

export function Pagination({
  page,
  pageCount,
  hrefForPage,
  onPageChange,
  linkComponent: Link = 'a',
  className,
}: PaginationProps) {
  if (pageCount <= 1) return null;
  const itemBase =
    'inline-flex h-10 min-w-10 items-center justify-center rounded-full px-3 text-sm font-medium transition-shadow duration-200';

  const renderItem = (
    target: number,
    content: ReactNode,
    label: string,
    disabled = false,
    current = false,
  ) => {
    const className = cn(
      itemBase,
      current
        ? 'bg-brand-strong text-white shadow-neu-raised-sm'
        : 'bg-surface text-navy shadow-neu-raised-sm hover:shadow-neu-raised',
      disabled && 'pointer-events-none opacity-50 shadow-none',
    );
    if (hrefForPage && !disabled) {
      return (
        <Link
          href={hrefForPage(target)}
          aria-label={label}
          aria-current={current ? 'page' : undefined}
          className={className}
        >
          {content}
        </Link>
      );
    }
    return (
      <button
        type="button"
        aria-label={label}
        aria-current={current ? 'page' : undefined}
        disabled={disabled}
        onClick={() => onPageChange?.(target)}
        className={className}
      >
        {content}
      </button>
    );
  };

  return (
    <nav aria-label="Pagination" className={className}>
      <ul className="flex flex-wrap items-center gap-2">
        <li>
          {renderItem(
            page - 1,
            <ChevronLeft aria-hidden="true" className="size-4" />,
            'Previous page',
            page <= 1,
          )}
        </li>
        {pageWindow(page, pageCount).map((item, index) => (
          <li key={item === 'gap' ? `gap-${index}` : item}>
            {item === 'gap' ? (
              <span aria-hidden="true" className="px-1 text-muted">
                …
              </span>
            ) : (
              renderItem(item, item, `Page ${item}`, false, item === page)
            )}
          </li>
        ))}
        <li>
          {renderItem(
            page + 1,
            <ChevronRight aria-hidden="true" className="size-4" />,
            'Next page',
            page >= pageCount,
          )}
        </li>
      </ul>
    </nav>
  );
}

/* ───────────── Load more (cursor pagination, infinite lists) ───────────── */

export interface LoadMoreProps {
  onLoadMore: () => void;
  loading?: boolean;
  hasMore: boolean;
  shown?: number;
  total?: number;
  className?: string;
}

export function LoadMore({
  onLoadMore,
  loading = false,
  hasMore,
  shown,
  total,
  className,
}: LoadMoreProps) {
  return (
    <div className={cn('flex flex-col items-center gap-2', className)}>
      {shown !== undefined && total !== undefined ? (
        <p className="text-sm text-muted" aria-live="polite">
          Showing {shown} of {total}
        </p>
      ) : null}
      {hasMore ? (
        <Button onClick={onLoadMore} loading={loading} loadingLabel="Loading more results">
          Load more
        </Button>
      ) : null}
    </div>
  );
}
