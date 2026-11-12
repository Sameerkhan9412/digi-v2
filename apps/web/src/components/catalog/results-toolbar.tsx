import { Suspense, type ReactNode } from 'react';
import { type CatalogFilters, filtersHref, sortOptionsFor } from '@/lib/search-params';
import { FiltersShell } from './filters-shell';
import { SortSelect } from './sort-select';

export function activeFilterCount(filters: CatalogFilters): number {
  return [
    filters.city,
    filters.state,
    filters.priceMin,
    filters.priceMax,
    filters.businessType,
    filters.verified,
    filters.exporter,
  ].filter((value) => value !== undefined).length;
}

/** Result count + sort, wrapped in a GET form so sorting works without JavaScript. */
export function ResultsToolbar({
  pathname,
  filters,
  total,
  label,
}: {
  pathname: string;
  filters: CatalogFilters;
  total: number;
  label: ReactNode;
}) {
  const options = sortOptionsFor(filters.type);
  const hrefFor = Object.fromEntries(
    options.map((option) => [
      option.value,
      filtersHref(pathname, { ...filters, sort: option.value }, ['page']),
    ]),
  );
  return (
    <form
      action={pathname}
      method="get"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      {(
        ['q', 'type', 'category', 'city', 'state', 'priceMin', 'priceMax', 'businessType'] as const
      ).map((key) => {
        const value = filters[key];
        if (
          value === undefined ||
          (key === 'type' && value === 'products') ||
          (key === 'category' && pathname !== '/search')
        )
          return null;
        return <input key={key} type="hidden" name={key} value={String(value)} />;
      })}
      {filters.verified ? <input type="hidden" name="verified" value="true" /> : null}
      {filters.exporter ? <input type="hidden" name="exporter" value="true" /> : null}
      <p className="text-sm text-teal" aria-live="polite">
        <strong className="font-semibold text-navy">
          {new Intl.NumberFormat('en-IN').format(total)}
        </strong>{' '}
        {label}
      </p>
      <SortSelect options={options} value={filters.sort} hrefFor={hrefFor} />
    </form>
  );
}

/** Layout: filters (sidebar/drawer) + results column. */
export function CatalogLayout({
  filtersPanel,
  filters,
  children,
}: {
  filtersPanel: ReactNode;
  filters: CatalogFilters;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <Suspense fallback={null}>
        <FiltersShell activeCount={activeFilterCount(filters)}>{filtersPanel}</FiltersShell>
      </Suspense>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
