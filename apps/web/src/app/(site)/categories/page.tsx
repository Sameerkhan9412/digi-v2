import { APP_NAME } from '@digimart/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { getCategoryTree } from '@/lib/api';

export function generateMetadata(): Metadata {
  return {
    title: 'All categories',
    description: `Browse every product and service category on ${APP_NAME}: industrial machinery, textiles, building materials, electronics, food and more.`,
    alternates: { canonical: '/categories' },
  };
}

export default async function CategoriesPage() {
  const categories = await getCategoryTree();
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-6">
      <Breadcrumbs items={[{ name: 'All categories', path: '/categories' }]} />
      <h1 className="mt-4 text-3xl font-semibold">All categories</h1>
      <p className="mt-1 text-teal">{categories.length} industries, grouped by sector.</p>

      <nav aria-label="Jump to category" className="mt-6 flex flex-wrap gap-2">
        {categories.map((category) => (
          <a
            key={category.id}
            href={`#${category.slug}`}
            className="rounded-full bg-surface px-3 py-1.5 text-sm text-teal shadow-neu-raised-sm hover:text-navy"
          >
            {category.name}
          </a>
        ))}
      </nav>

      <div className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {categories.map((category) => (
          <section
            key={category.id}
            id={category.slug}
            aria-labelledby={`h-${category.slug}`}
            className="scroll-mt-40 rounded-card bg-surface p-6 shadow-neu-raised-sm"
          >
            <h2 id={`h-${category.slug}`} className="text-lg font-semibold">
              <Link href={`/category/${category.slug}`} className="hover:text-brand-strong">
                {category.name}
              </Link>
            </h2>
            <ul className="mt-3 flex flex-col gap-1.5">
              {category.children.map((child) => (
                <li key={child.id}>
                  <Link
                    href={`/category/${child.slug}`}
                    className="text-sm text-teal hover:text-brand-strong hover:underline"
                  >
                    {child.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
