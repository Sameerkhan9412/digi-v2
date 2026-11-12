import { Button, buttonClasses, EmptyState, Input, Select } from '@digimart/ui';
import { ClipboardList, Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { BuyLeadGrid } from '@/components/catalog/grids';
import { PageLinks } from '@/components/catalog/page-links';
import { getCategoryTree } from '@/lib/api';
import { getBuyLeads } from '@/lib/catalog';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() || undefined;

async function filtersFrom(searchParams: Props['searchParams']) {
  const query = await searchParams;
  return {
    q: one(query.q)?.slice(0, 120),
    category: one(query.category)?.slice(0, 120),
    city: one(query.city)?.slice(0, 80),
    page: Math.min(100, Math.max(1, Number(one(query.page)) || 1)),
  };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const filters = await filtersFrom(searchParams);
  const where = filters.city ? ` in ${filters.city}` : '';
  const filtered = Boolean(filters.q || filters.category || filters.city || filters.page > 1);
  return {
    title: `Latest buy leads${where} – buyer requirements from across India`,
    description: `Fresh requirements from verified buyers${where}. Unlock a lead and send your quotation on Digimart 360.`,
    alternates: { canonical: '/buy-leads' },
    // Filtered and deep pages are thin variations of the main list.
    robots: filtered ? { index: false, follow: true } : undefined,
  };
}

/** `/buy-leads`: open requirements (no contact details), filterable by category and city. */
export default async function BuyLeadsPage({ searchParams }: Props) {
  const filters = await filtersFrom(searchParams);
  const [result, tree] = await Promise.all([
    getBuyLeads({
      q: filters.q,
      category: filters.category,
      city: filters.city,
      page: filters.page,
      limit: 18,
    }),
    getCategoryTree(),
  ]);
  const leads = result?.data ?? [];
  const meta = result?.meta;

  const hrefFor = (page: number) => {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.category) params.set('category', filters.category);
    if (filters.city) params.set('city', filters.city);
    if (page > 1) params.set('page', String(page));
    const qs = params.toString();
    return qs ? `/buy-leads?${qs}` : '/buy-leads';
  };
  const categoryOptions = tree.flatMap((parent) => [
    { value: parent.slug, label: parent.name },
    ...parent.children.map((child) => ({ value: child.slug, label: `› ${child.name}` })),
  ]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <Breadcrumbs items={[{ name: 'Buy leads', path: '/buy-leads' }]} />
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl">Buy leads</h1>
          <p className="mt-1 text-teal">
            Live requirements from buyers. Unlock a lead to see the buyer’s contact details.
          </p>
        </div>
        <Link href="/post-requirement" className={buttonClasses({ variant: 'accent' })}>
          Post your requirement
        </Link>
      </div>

      <form
        method="get"
        action="/buy-leads"
        role="search"
        aria-label="Filter buy leads"
        className="mt-6 grid gap-3 rounded-card bg-surface p-4 shadow-neu-raised-sm sm:grid-cols-2 lg:grid-cols-[2fr_1.5fr_1fr_auto] lg:items-end"
      >
        <Input
          label="Search"
          name="q"
          defaultValue={filters.q}
          placeholder="e.g. cotton yarn"
          leftIcon={<Search aria-hidden="true" className="size-4" />}
        />
        <Select
          label="Category"
          name="category"
          options={categoryOptions}
          placeholder="All categories"
          defaultValue={filters.category ?? ''}
        />
        <Input label="City" name="city" defaultValue={filters.city} placeholder="Any city" />
        <Button type="submit" variant="primary">
          Apply
        </Button>
      </form>

      <p className="mt-6 text-sm text-muted" aria-live="polite">
        {meta ? `${new Intl.NumberFormat('en-IN').format(meta.total)} open buy leads` : ''}
      </p>
      <div className="mt-3">
        {leads.length > 0 ? (
          <BuyLeadGrid leads={leads} />
        ) : (
          <EmptyState
            icon={<ClipboardList />}
            title="No buy leads match these filters"
            description="Try another category or city, or clear the filters to see every open requirement."
            action={
              <Link href="/buy-leads" className={buttonClasses({ variant: 'primary' })}>
                Clear filters
              </Link>
            }
          />
        )}
      </div>
      {meta ? <PageLinks page={meta.page} pageCount={meta.pageCount} hrefFor={hrefFor} /> : null}
    </div>
  );
}
