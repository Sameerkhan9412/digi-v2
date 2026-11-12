import type { Metadata } from 'next';
import Link from 'next/link';
import { PageLinks } from '@/components/catalog/page-links';
import { getTemplate } from '@/components/sites/registry';
import type { SiteCardProduct } from '@/components/sites/types';
import { getSiteProducts, liveSite } from '@/lib/sites/data';

interface Props {
  params: Promise<{ host: string }>;
  searchParams: Promise<{ category?: string; page?: string }>;
}

const pageOf = (raw?: string) => Math.min(100, Math.max(1, Number.parseInt(raw ?? '1', 10) || 1));

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const site = await liveSite((await params).host);
  if (!site) return {};
  const { category, page } = await searchParams;
  const current = site.categories.find((c) => c.slug === category);
  const query = new URLSearchParams();
  if (current) query.set('category', current.slug);
  if (pageOf(page) > 1) query.set('page', String(pageOf(page)));
  const qs = query.toString();
  return {
    title: current ? current.name : 'Products',
    description: current
      ? `${current.name} from ${site.profile.name}: ${current.count} products. Send an enquiry for prices.`
      : `Products and services from ${site.profile.name}, ${site.profile.city}.`,
    alternates: { canonical: `/products${qs ? `?${qs}` : ''}` },
  };
}

/** Products by category, paginated, from the company's live marketplace listings. */
export default async function SiteProductsPage({ params, searchParams }: Props) {
  const site = await liveSite((await params).host);
  if (!site) return null;
  const { category: raw, page: rawPage } = await searchParams;
  const category = site.categories.find((c) => c.slug === raw);
  const page = pageOf(rawPage);
  const result = await getSiteProducts(site, { category: category?.slug, page });
  const t = getTemplate(site.template, site.version);
  const products: SiteCardProduct[] = (result?.data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    image: p.image,
    priceMin: p.priceMin,
    priceMax: p.priceMax,
    priceUnit: p.priceUnit,
    moq: p.moq,
    moqUnit: p.moqUnit,
    category: p.category,
  }));
  const hrefFor = (n: number) => {
    const query = new URLSearchParams();
    if (category) query.set('category', category.slug);
    if (n > 1) query.set('page', String(n));
    const qs = query.toString();
    return `/products${qs ? `?${qs}` : ''}`;
  };

  return (
    <div className={t.section}>
      <t.Heading
        as="h1"
        title={category ? category.name : 'Our products'}
        subtitle={`${result?.meta.total ?? 0} ${category ? 'in this category' : 'products and services'}`}
      />
      {site.categories.length > 1 ? (
        <nav aria-label="Categories" className="mb-10">
          <t.Categories categories={site.categories} active={category?.slug} />
          {category ? (
            <p className="mt-4 text-center text-sm">
              <Link href="/products" className="font-medium text-brand-strong hover:underline">
                Show all products
              </Link>
            </p>
          ) : null}
        </nav>
      ) : null}
      {products.length ? (
        <ul className={t.productGrid}>
          {products.map((product) => (
            <li key={product.id}>
              <t.ProductCard product={product} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-12 text-center text-teal">
          No products here yet.{' '}
          <Link href="/contact" className="font-medium text-brand-strong hover:underline">
            Tell us what you need
          </Link>
          .
        </p>
      )}
      {result ? (
        <PageLinks page={result.meta.page} pageCount={result.meta.pageCount} hrefFor={hrefFor} />
      ) : null}
    </div>
  );
}
