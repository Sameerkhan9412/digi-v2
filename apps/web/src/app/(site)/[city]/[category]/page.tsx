import { APP_NAME, slugify } from '@digimart/shared';
import { buttonClasses, EmptyState } from '@digimart/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { ProductGrid } from '@/components/catalog/grids';
import { PageLinks } from '@/components/catalog/page-links';
import { TOP_CITIES } from '@/components/layout/site-nav';
import { getCategory, getProducts } from '@/lib/catalog';
import { PAGE_SIZE, type RawSearchParams } from '@/lib/search-params';

type Props = {
  params: Promise<{ city: string; category: string }>;
  searchParams: Promise<RawSearchParams>;
};

/** Only the footer's top cities have landing pages, so this route never swallows other URLs. */
const cityFor = (slug: string) => TOP_CITIES.find((city) => slugify(city) === slug);

const pageOf = (raw: RawSearchParams) => {
  const value = Array.isArray(raw.page) ? raw.page[0] : raw.page;
  return Math.min(200, Math.max(1, Number(value) || 1));
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { city: citySlug, category: categorySlug } = await params;
  const city = cityFor(citySlug);
  const category = city ? await getCategory(categorySlug) : null;
  if (!city || !category) return { title: 'Page not found', robots: { index: false } };
  const page = pageOf(await searchParams);
  return {
    title: `${category.name} Suppliers & Manufacturers in ${city}`,
    description: `Find verified ${category.name.toLowerCase()} suppliers, manufacturers and wholesalers in ${city}. Compare prices and get quotes on ${APP_NAME}.`,
    alternates: { canonical: `/${citySlug}/${category.slug}` },
    robots: page > 1 ? { index: false, follow: true } : undefined,
  };
}

export default async function CityCategoryPage({ params, searchParams }: Props) {
  const { city: citySlug, category: categorySlug } = await params;
  const city = cityFor(citySlug);
  if (!city) notFound();
  const category = await getCategory(categorySlug);
  if (!category) notFound();

  const page = pageOf(await searchParams);
  const result = await getProducts({ category: category.slug, city, page, limit: PAGE_SIZE });
  const products = result?.data ?? [];
  const meta = result?.meta;
  const base = `/${citySlug}/${category.slug}`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-6">
      <Breadcrumbs
        items={[
          { name: category.name, path: `/category/${category.slug}` },
          { name: city, path: base },
        ]}
      />
      <header className="mt-4">
        <h1 className="text-2xl font-semibold sm:text-3xl">
          {category.name} suppliers in {city}
        </h1>
        <p className="mt-1 max-w-3xl text-teal">
          Verified {category.name.toLowerCase()} manufacturers, wholesalers and traders in {city}.{' '}
          <Link
            href={`/category/${category.slug}`}
            className="font-medium text-brand-strong hover:underline"
          >
            See {category.name} across India
          </Link>
          .
        </p>
      </header>

      <div className="mt-6">
        {products.length > 0 ? (
          <ProductGrid products={products} priorityCount={4} />
        ) : (
          <EmptyState
            title={`No ${category.name.toLowerCase()} listed in ${city} yet`}
            description="Post your requirement and suppliers from here and elsewhere will send quotes."
            action={
              <Link
                href={`/post-requirement?category=${category.slug}`}
                className={buttonClasses({ variant: 'accent' })}
              >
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
          hrefFor={(next) => (next > 1 ? `${base}?page=${next}` : base)}
        />
      ) : null}

      <nav aria-label={`${category.name} in other cities`} className="mt-10">
        <h2 className="text-lg font-semibold">{category.name} in other cities</h2>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
          {TOP_CITIES.filter((other) => other !== city).map((other) => (
            <li key={other}>
              <Link
                href={`/${slugify(other)}/${category.slug}`}
                className="text-sm text-teal hover:text-brand-strong hover:underline"
              >
                {other}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
