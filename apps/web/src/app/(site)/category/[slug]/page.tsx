import { APP_NAME } from '@digimart/shared';
import { buttonClasses, EmptyState } from '@digimart/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { FiltersPanel } from '@/components/catalog/filters';
import { ProductGrid } from '@/components/catalog/grids';
import { PageLinks } from '@/components/catalog/page-links';
import { CatalogLayout, ResultsToolbar } from '@/components/catalog/results-toolbar';
import { getCategory, getProducts } from '@/lib/catalog';
import { filtersHref, PAGE_SIZE, parseFilters, type RawSearchParams } from '@/lib/search-params';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<RawSearchParams> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategory(slug);
  if (!category) return { title: 'Category not found' };
  const filters = parseFilters(await searchParams);
  const filtered =
    filters.page > 1 ||
    filters.city ||
    filters.state ||
    filters.verified ||
    filters.exporter ||
    filters.priceMin ||
    filters.priceMax;
  return {
    title: `${category.name} – Manufacturers, Suppliers & Exporters in India`,
    description:
      category.description ??
      `Buy ${category.name.toLowerCase()} from ${category.productCount}+ verified suppliers on ${APP_NAME}. Compare prices and get quotes.`,
    alternates: { canonical: `/category/${category.slug}` },
    // Filtered and deep pages point to the canonical listing and are not indexed separately.
    robots: filtered ? { index: false, follow: true } : undefined,
    openGraph: { images: category.image ? [{ url: category.image.full }] : undefined },
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const filters = parseFilters(await searchParams, { category: slug });
  const category = await getCategory(slug);
  if (!category) notFound();

  const result = await getProducts({
    category: category.slug,
    city: filters.city,
    state: filters.state,
    priceMin: filters.priceMin,
    priceMax: filters.priceMax,
    businessType: filters.businessType,
    verified: filters.verified ? 'true' : undefined,
    exporter: filters.exporter ? 'true' : undefined,
    sort: filters.sort as 'relevance',
    page: filters.page,
    limit: PAGE_SIZE,
  });
  const products = result?.data ?? [];
  const meta = result?.meta;
  const pathname = `/category/${category.slug}`;
  const pageFilters = { ...filters, category: undefined };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-6">
      <Breadcrumbs
        items={category.breadcrumb.map((crumb) => ({
          name: crumb.name,
          path: `/category/${crumb.slug}`,
        }))}
      />
      <header className="mt-4">
        <h1 className="text-2xl font-semibold sm:text-3xl">{category.name}</h1>
        {category.description ? (
          <p className="mt-1 max-w-3xl text-teal">{category.description}</p>
        ) : null}
      </header>

      {category.children.length > 0 ? (
        <nav aria-label={`${category.name} subcategories`} className="mt-5">
          <ul className="flex flex-wrap gap-2">
            {category.children.map((child) => (
              <li key={child.id}>
                <Link
                  href={`/category/${child.slug}`}
                  className="inline-flex items-center gap-2 rounded-full bg-surface px-4 py-2 text-sm text-navy shadow-neu-raised-sm transition-shadow hover:shadow-neu-raised"
                >
                  {child.name}
                  <span className="text-muted">{child.productCount}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      <div className="mt-8">
        <CatalogLayout
          filters={filters}
          filtersPanel={
            <FiltersPanel pathname={pathname} filters={pageFilters} showCategories={false} />
          }
        >
          <ResultsToolbar
            pathname={pathname}
            filters={pageFilters}
            total={meta?.total ?? 0}
            label={`products in ${category.name}`}
          />
          <div className="mt-5">
            {products.length > 0 ? (
              <ProductGrid products={products} priorityCount={4} columns={3} />
            ) : (
              <EmptyState
                title="No products match these filters"
                description="Try removing a filter, or post your requirement and let suppliers come to you."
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
              hrefFor={(page) => filtersHref(pathname, { ...pageFilters, page })}
            />
          ) : null}
        </CatalogLayout>
      </div>

      {category.seoIntro ? (
        <section
          aria-labelledby="about-category"
          className="mt-14 rounded-card p-6 shadow-neu-inset"
        >
          <h2 id="about-category" className="text-lg font-semibold">
            About {category.name}
          </h2>
          <p className="mt-2 max-w-4xl text-sm leading-relaxed text-teal">{category.seoIntro}</p>
        </section>
      ) : null}
    </div>
  );
}
