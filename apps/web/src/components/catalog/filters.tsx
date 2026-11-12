import { BUSINESS_TYPE_LABELS, BUSINESS_TYPES } from '@digimart/shared';
import { buttonClasses, Checkbox, Input, Select } from '@digimart/ui';
import Link from 'next/link';
import type { SearchResult } from '@/lib/catalog';
import { type CatalogFilters, filtersHref } from '@/lib/search-params';

type Facets = SearchResult['facets'];

/**
 * Filter sidebar as a plain GET form: works without JavaScript, every combination is a
 * shareable URL. Category facets are links (they change the result set more than a filter).
 */
export function FiltersPanel({
  pathname,
  filters,
  facets,
  showCategories = true,
  showPrice = true,
  showBusiness = true,
}: {
  pathname: string;
  filters: CatalogFilters;
  facets?: Facets;
  showCategories?: boolean;
  showPrice?: boolean;
  showBusiness?: boolean;
}) {
  const cityOptions = [
    ...new Set([
      ...(facets?.cities.map((c) => c.value) ?? []),
      ...(filters.city ? [filters.city] : []),
    ]),
  ];
  return (
    <div className="flex flex-col gap-6">
      {showCategories && facets && facets.categories.length > 0 ? (
        <section aria-labelledby="facet-categories">
          <h2 id="facet-categories" className="text-sm font-semibold text-navy">
            Category
          </h2>
          <ul className="mt-2 flex flex-col gap-1">
            {facets.categories.map((facet) => {
              const active = filters.category === facet.value;
              return (
                <li key={facet.value}>
                  <Link
                    href={filtersHref(
                      pathname,
                      { ...filters, category: active ? undefined : facet.value },
                      ['page'],
                    )}
                    aria-current={active ? 'true' : undefined}
                    className={`flex justify-between gap-2 rounded-control px-2 py-1.5 text-sm ${active ? 'bg-surface font-semibold text-brand-strong shadow-neu-inset' : 'text-teal hover:text-navy'}`}
                  >
                    <span>{facet.label}</span>
                    <span className="text-muted">{facet.count}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <form action={pathname} method="get" className="flex flex-col gap-5">
        {filters.q ? <input type="hidden" name="q" value={filters.q} /> : null}
        {filters.type !== 'products' ? (
          <input type="hidden" name="type" value={filters.type} />
        ) : null}
        {filters.category && pathname === '/search' ? (
          <input type="hidden" name="category" value={filters.category} />
        ) : null}
        {filters.sort ? <input type="hidden" name="sort" value={filters.sort} /> : null}

        {cityOptions.length > 0 ? (
          <Select
            label="City"
            name="city"
            defaultValue={filters.city ?? ''}
            placeholder="All cities"
            options={cityOptions.map((city) => ({ value: city, label: city }))}
          />
        ) : (
          <Input
            label="City"
            name="city"
            defaultValue={filters.city ?? ''}
            placeholder="e.g. Surat"
            autoComplete="address-level2"
          />
        )}
        <Input
          label="State"
          name="state"
          defaultValue={filters.state ?? ''}
          placeholder="e.g. Gujarat"
          autoComplete="address-level1"
        />

        {showPrice ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-sm font-medium text-navy">Price (₹)</legend>
            <div className="grid grid-cols-2 gap-2">
              <Input
                label="Minimum price"
                hideLabel
                name="priceMin"
                type="number"
                min={0}
                inputMode="numeric"
                placeholder="Min"
                defaultValue={filters.priceMin ?? ''}
              />
              <Input
                label="Maximum price"
                hideLabel
                name="priceMax"
                type="number"
                min={0}
                inputMode="numeric"
                placeholder="Max"
                defaultValue={filters.priceMax ?? ''}
              />
            </div>
          </fieldset>
        ) : null}

        {showBusiness ? (
          <>
            <Select
              label="Business type"
              name="businessType"
              defaultValue={filters.businessType ?? ''}
              placeholder="Any"
              options={BUSINESS_TYPES.map((type) => ({
                value: type,
                label: BUSINESS_TYPE_LABELS[type],
              }))}
            />
            <div className="flex flex-col gap-3">
              <Checkbox
                label="Verified suppliers only"
                name="verified"
                value="true"
                defaultChecked={filters.verified}
              />
              <Checkbox
                label="Exporters only"
                name="exporter"
                value="true"
                defaultChecked={filters.exporter}
              />
            </div>
          </>
        ) : null}

        <div className="flex flex-wrap gap-3">
          <button type="submit" className={buttonClasses({ variant: 'primary', size: 'sm' })}>
            Apply filters
          </button>
          <Link
            href={filtersHref(pathname, {
              type: filters.type,
              q: filters.q,
              category: pathname === '/search' ? filters.category : undefined,
              sort: filters.sort,
            })}
            className={buttonClasses({ variant: 'ghost', size: 'sm' })}
          >
            Clear
          </Link>
        </div>
      </form>
    </div>
  );
}
