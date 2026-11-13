import { buttonClasses, EmptyState } from '@digimart/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { CompanyGrid } from '@/components/catalog/grids';
import { PageLinks } from '@/components/catalog/page-links';
import { getCategoryTree } from '@/lib/api';
import { getCompanies } from '@/lib/catalog';
import { PAGE_SIZE, type RawSearchParams } from '@/lib/search-params';

type Props = { searchParams: Promise<RawSearchParams> };

/** Export destinations most buyers look for; any other country can be typed in the URL. */
const COUNTRIES = [
  'UAE',
  'USA',
  'United Kingdom',
  'Germany',
  'Australia',
  'Singapore',
  'Saudi Arabia',
  'Nepal',
  'Bangladesh',
  'South Africa',
];

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 60) || undefined;

function parse(raw: RawSearchParams) {
  return {
    country: one(raw.country),
    category: one(raw.category),
    page: Math.min(200, Math.max(1, Number(one(raw.page)) || 1)),
  };
}

const href = (next: { country?: string; category?: string; page?: number }) => {
  const params = new URLSearchParams();
  if (next.country) params.set('country', next.country);
  if (next.category) params.set('category', next.category);
  if (next.page && next.page > 1) params.set('page', String(next.page));
  const qs = params.toString();
  return qs ? `/exporters?${qs}` : '/exporters';
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { country, category, page } = parse(await searchParams);
  return {
    title: country ? `Exporters to ${country} from India` : 'Indian Exporters & Verified Suppliers',
    description:
      'Find verified Indian exporters by destination country and product category. Compare suppliers and get quotes on Digimart 360.',
    alternates: { canonical: '/exporters' },
    // Filtered and deep pages are not indexed separately.
    robots: country || category || page > 1 ? { index: false, follow: true } : undefined,
  };
}

export default async function ExportersPage({ searchParams }: Props) {
  const filters = parse(await searchParams);
  const [result, categories] = await Promise.all([
    getCompanies({
      exporter: 'true',
      exportCountry: filters.country,
      category: filters.category,
      page: filters.page,
      limit: PAGE_SIZE,
    }),
    getCategoryTree(),
  ]);
  const companies = result?.data ?? [];
  const meta = result?.meta;
  const chip = (active: boolean) =>
    `inline-flex rounded-full px-4 py-2 text-sm transition-shadow ${
      active
        ? 'bg-surface font-medium text-brand-strong shadow-neu-inset'
        : 'bg-surface text-navy shadow-neu-raised-sm hover:shadow-neu-raised'
    }`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-6">
      <Breadcrumbs items={[{ name: 'Exporters', path: '/exporters' }]} />
      <header className="mt-4">
        <h1 className="text-2xl font-semibold sm:text-3xl">
          {filters.country ? `Indian exporters to ${filters.country}` : 'Exporters from India'}
        </h1>
        <p className="mt-1 max-w-3xl text-teal">
          Manufacturers and traders that ship overseas. Choose a destination or a product category
          to narrow the list, then send an enquiry.
        </p>
      </header>

      <nav aria-label="Export destination" className="mt-6">
        <h2 className="text-sm font-semibold text-navy">Destination</h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          <li>
            <Link
              href={href({ category: filters.category })}
              aria-current={!filters.country ? 'page' : undefined}
              className={chip(!filters.country)}
            >
              All countries
            </Link>
          </li>
          {COUNTRIES.map((country) => (
            <li key={country}>
              <Link
                href={href({ country, category: filters.category })}
                aria-current={filters.country === country ? 'page' : undefined}
                className={chip(filters.country === country)}
              >
                {country}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <nav aria-label="Product category" className="mt-5">
        <h2 className="text-sm font-semibold text-navy">Category</h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          <li>
            <Link
              href={href({ country: filters.country })}
              aria-current={!filters.category ? 'page' : undefined}
              className={chip(!filters.category)}
            >
              All categories
            </Link>
          </li>
          {categories.map((category) => (
            <li key={category.id}>
              <Link
                href={href({ country: filters.country, category: category.slug })}
                aria-current={filters.category === category.slug ? 'page' : undefined}
                className={chip(filters.category === category.slug)}
              >
                {category.name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <p className="mt-6 text-sm text-teal" aria-live="polite">
        {meta ? `${new Intl.NumberFormat('en-IN').format(meta.total)} exporters` : null}
      </p>
      <div className="mt-3">
        {companies.length > 0 ? (
          <CompanyGrid companies={companies} />
        ) : (
          <EmptyState
            title="No exporters match yet"
            description="Try another country or category, or post your requirement and let exporters come to you."
            action={
              <Link href="/post-requirement" className={buttonClasses({ variant: 'accent' })}>
                Post your requirement
              </Link>
            }
          />
        )}
      </div>
      {meta ? (
        <PageLinks
          page={meta.page}
          pageCount={meta.pageCount}
          hrefFor={(page) => href({ country: filters.country, category: filters.category, page })}
        />
      ) : null}
    </div>
  );
}
