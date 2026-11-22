import { LoadingRegion, Skeleton, SkeletonText } from '@digimart/ui';
import type { ReactNode } from 'react';

/**
 * Building blocks for the `loading.tsx` files (route-level loading states). They mirror the
 * real layouts (same containers, grids and card proportions) so nothing jumps when the data
 * arrives. All of them are server components with no data of their own.
 */

const TILE = 'rounded-card bg-surface shadow-neu-raised-sm';

/** Public pages: the same container the real pages use. */
export function PublicPageSkeleton({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-6">
      <LoadingRegion label={label}>
        <div className="flex flex-col gap-6">{children}</div>
      </LoadingRegion>
    </div>
  );
}

/** Dashboards: the layout already draws the sidebar, so only the content area is filled. */
export function DashboardSkeleton({ label, children }: { label: string; children: ReactNode }) {
  return (
    <LoadingRegion label={label}>
      <div className="flex flex-col gap-5">{children}</div>
    </LoadingRegion>
  );
}

export function HeadingSkeleton({ subtitle = true }: { subtitle?: boolean }) {
  return (
    <div className="flex flex-col gap-2.5">
      <Skeleton className="h-8 w-2/3 max-w-md" />
      {subtitle ? <Skeleton className="h-4 w-1/2 max-w-sm" /> : null}
    </div>
  );
}

export function ChipsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="flex flex-wrap gap-2">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-9 w-24 rounded-full" />
      ))}
    </div>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className={`${TILE} overflow-hidden`}>
      <Skeleton className="aspect-square w-full rounded-none" />
      <div className="flex flex-col gap-2 p-3">
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-2/5" />
        <SkeletonText lines={2} />
        <Skeleton className="mt-1 h-9 w-full" />
      </div>
    </div>
  );
}

/** Same grid as `ProductGrid`: 2 columns at 360px, 3 at 768px, 4 at 1280px. */
export function ProductGridSkeleton({
  count = 8,
  columns = 4,
}: {
  count?: number;
  columns?: 3 | 4;
}) {
  return (
    <ul
      aria-hidden="true"
      className={`grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 ${columns === 4 ? 'xl:grid-cols-4' : ''}`}
    >
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>
          <ProductCardSkeleton />
        </li>
      ))}
    </ul>
  );
}

/** Company cards: logo, name, location, badges, summary. */
export function CompanyGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <ul aria-hidden="true" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className={`${TILE} flex flex-col gap-3 p-4`}>
          <div className="flex items-center gap-3">
            <Skeleton className="size-14 shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3.5 w-1/2" />
            </div>
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-6 w-20 rounded-full" />
            <Skeleton className="h-6 w-16 rounded-full" />
          </div>
          <SkeletonText lines={2} />
        </li>
      ))}
    </ul>
  );
}

/** Buy-lead cards: title, summary, quantity and budget, location, button. */
export function LeadGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <ul aria-hidden="true" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className={`${TILE} flex flex-col gap-3 p-5`}>
          <Skeleton className="h-5 w-4/5" />
          <SkeletonText lines={2} />
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-4" />
            <Skeleton className="h-4" />
          </div>
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-9 w-full" />
        </li>
      ))}
    </ul>
  );
}

/** Category tiles: an image block and a name. */
export function TileGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <ul aria-hidden="true" className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className={`${TILE} flex flex-col gap-3 p-3`}>
          <Skeleton className="aspect-[4/3] w-full" />
          <Skeleton className="h-4 w-3/4" />
        </li>
      ))}
    </ul>
  );
}

/** The filters sidebar of the search and category pages (a drawer on mobile, so hidden there). */
export function FiltersSkeleton() {
  return (
    <aside aria-hidden="true" className={`${TILE} hidden flex-col gap-5 p-5 lg:flex`}>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="flex flex-col gap-2.5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      ))}
    </aside>
  );
}

/** Search and category pages: tabs or chips, filters beside a toolbar and a product grid. */
export function ListingSkeleton({ chips = false }: { chips?: boolean }) {
  return (
    <>
      <HeadingSkeleton />
      {chips ? <ChipsSkeleton /> : <Skeleton className="h-11 w-full max-w-md rounded-full" />}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <FiltersSkeleton />
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-9 w-36" />
          </div>
          <ProductGridSkeleton count={9} columns={3} />
        </div>
      </div>
    </>
  );
}

/** A table: a header row and `rows` body rows. Flat, like the real ones. */
export function TableSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-card bg-surface shadow-neu-flat">
      <div className="flex gap-4 border-b border-shadow-dark px-4 py-3">
        {Array.from({ length: columns }, (_, i) => (
          <Skeleton key={i} className="h-3.5 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div
          key={r}
          className="flex items-center gap-4 border-b border-shadow-dark px-4 py-4 last:border-0"
        >
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} className={c === 0 ? 'h-5 flex-[2]' : 'h-4 flex-1'} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function StatTilesSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`${TILE} flex flex-col gap-3 p-5`}>
          <Skeleton className="h-3.5 w-1/2" />
          <Skeleton className="h-8 w-2/5" />
        </div>
      ))}
    </div>
  );
}

/** Inbox rows: an avatar, two lines and a time. */
export function ListRowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <ul aria-hidden="true" className={`${TILE} divide-y divide-shadow-dark`}>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex items-center gap-3 p-4">
          <Skeleton className="size-11 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3.5 w-3/4" />
          </div>
          <Skeleton className="h-3.5 w-12" />
        </li>
      ))}
    </ul>
  );
}

/** Chat bubbles for a conversation that is still loading. */
export function ConversationSkeleton() {
  return (
    <div aria-hidden="true" className={`${TILE} flex flex-col gap-4 p-5`}>
      <Skeleton className="h-12 w-3/5 max-w-sm" />
      <Skeleton className="ml-auto h-16 w-2/3 max-w-md" />
      <Skeleton className="h-10 w-1/2 max-w-xs" />
      <Skeleton className="ml-auto h-12 w-3/5 max-w-sm" />
    </div>
  );
}

/** Product page: gallery, name and price, buttons, specifications and the seller card. */
export function ProductDetailSkeleton() {
  return (
    <>
      <Skeleton className="h-4 w-2/3 max-w-lg" />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3">
          <Skeleton className="aspect-square w-full rounded-card" />
          <div className="flex gap-3">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="size-16 shrink-0" />
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-9 w-4/5" />
          <Skeleton className="h-7 w-1/3" />
          <SkeletonText lines={3} />
          <div className="flex flex-wrap gap-3">
            <Skeleton className="h-11 w-44" />
            <Skeleton className="h-11 w-44" />
          </div>
          <div className={`${TILE} flex flex-col gap-3 p-4`}>
            <Skeleton className="h-4 w-1/4" />
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-4 w-full" />
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

/** Company page: banner, logo and name, tabs, product grid. */
export function CompanyProfileSkeleton() {
  return (
    <>
      <Skeleton className="h-40 w-full rounded-card sm:h-56" />
      <div className="flex items-center gap-4">
        <Skeleton className="size-20 shrink-0 rounded-full" />
        <div className="flex flex-1 flex-col gap-2.5">
          <Skeleton className="h-7 w-1/2 max-w-sm" />
          <Skeleton className="h-4 w-1/3 max-w-xs" />
        </div>
      </div>
      <ChipsSkeleton count={4} />
      <ProductGridSkeleton count={8} />
    </>
  );
}

/** Text pages (CMS, help, buy lead detail): a heading and paragraphs. */
export function ArticleSkeleton() {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <HeadingSkeleton />
      <SkeletonText lines={5} />
      <SkeletonText lines={4} />
      <SkeletonText lines={5} />
    </div>
  );
}
