import { buttonClasses, cn, EmptyState } from '@digimart/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { FiltersPanel } from '@/components/catalog/filters';
import { BuyLeadGrid, CompanyGrid, ProductGrid } from '@/components/catalog/grids';
import { PageLinks } from '@/components/catalog/page-links';
import { CatalogLayout, ResultsToolbar } from '@/components/catalog/results-toolbar';
import { SEARCH_TYPES as TABS } from '@/components/layout/site-nav';
import { search, type SearchQuery } from '@/lib/catalog';
import {
  type CatalogFilters,
  filtersHref,
  PAGE_SIZE,
  parseFilters,
  type RawSearchParams,
} from '@/lib/search-params';

type Props = { searchParams: Promise<RawSearchParams> };

const NOUN = { products: 'products', companies: 'suppliers', 'buy-leads': 'buy leads' } as const;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const filters = parseFilters(await searchParams);
  const subject = filters.q ? `“${filters.q}”` : NOUN[filters.type];
  return {
    title: filters.q ? `${subject} – ${NOUN[filters.type]}` : `Search ${NOUN[filters.type]}`,
    description: `Search results for ${subject} on Digimart 360: verified suppliers, prices and buy leads.`,
    // Internal search results are not indexed (thin, near-duplicate pages); links are followed.
    robots: { index: false, follow: true },
    alternates: { canonical: filtersHref('/search', { type: filters.type, q: filters.q }) },
  };
}

function toApiQuery(filters: CatalogFilters): SearchQuery {
  return {
    type: filters.type,
    q: filters.q,
    category: filters.category,
    city: filters.city,
    state: filters.state,
    priceMin: filters.type === 'products' ? filters.priceMin : undefined,
    priceMax: filters.type === 'products' ? filters.priceMax : undefined,
    businessType: filters.type === 'buy-leads' ? undefined : filters.businessType,
    verified: filters.verified ? 'true' : undefined,
    exporter: filters.exporter ? 'true' : undefined,
    sort: filters.sort as SearchQuery['sort'],
    page: filters.page,
    limit: PAGE_SIZE,
  };
}

export default async function SearchPage({ searchParams }: Props) {
  const filters = parseFilters(await searchParams);
  const { data, meta } = await search(toApiQuery(filters));
  const pathname = '/search';

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-6">
      <h1 className="text-2xl font-semibold sm:text-3xl">
        {filters.q ? (
          <>
            Results for <span className="text-brand-strong">“{filters.q}”</span>
          </>
        ) : (
          `Browse ${NOUN[filters.type]}`
        )}
      </h1>

      <nav aria-label="Search type" className="mt-5">
        <ul className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-surface p-1 shadow-neu-inset">
          {TABS.map((tab) => {
            const active = tab.value === filters.type;
            return (
              <li key={tab.value}>
                <Link
                  href={filtersHref(pathname, {
                    type: tab.value,
                    q: filters.q,
                    city: filters.city,
                    state: filters.state,
                  })}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'block whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-shadow',
                    active
                      ? 'bg-surface text-navy shadow-neu-raised-sm'
                      : 'text-teal hover:text-navy',
                  )}
                >
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mt-6">
        <CatalogLayout
          filters={filters}
          filtersPanel={
            <FiltersPanel
              pathname={pathname}
              filters={filters}
              facets={data.facets}
              showPrice={filters.type === 'products'}
              showBusiness={filters.type !== 'buy-leads'}
            />
          }
        >
          <ResultsToolbar
            pathname={pathname}
            filters={filters}
            total={meta.total}
            label={`${NOUN[filters.type]} found`}
          />
          <div className="mt-5">
            {data.items.length === 0 ? (
              <EmptyState
                title={
                  filters.q
                    ? `No ${NOUN[filters.type]} found for “${filters.q}”`
                    : `No ${NOUN[filters.type]} match these filters`
                }
                description="Check the spelling, try a broader term, or post your requirement and let suppliers send you quotes."
                action={
                  <Link
                    href={`/post-requirement${filters.q ? `?product=${encodeURIComponent(filters.q)}` : ''}`}
                    className={buttonClasses({ variant: 'accent' })}
                  >
                    Post your requirement
                  </Link>
                }
              />
            ) : data.type === 'products' ? (
              <ProductGrid products={data.items} priorityCount={4} columns={3} />
            ) : data.type === 'companies' ? (
              <CompanyGrid companies={data.items} />
            ) : (
              <BuyLeadGrid leads={data.items} />
            )}
          </div>
          <PageLinks
            page={meta.page}
            pageCount={meta.pageCount}
            hrefFor={(page) => filtersHref(pathname, { ...filters, page })}
          />
        </CatalogLayout>
      </div>
    </div>
  );
}
