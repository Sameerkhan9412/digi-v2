import { buttonClasses, cn, EmptyState } from '@digimart/ui';
import { Heart } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CompanyTileFor, ProductTileFor } from '@/components/catalog/grids';
import { PageLinks } from '@/components/catalog/page-links';
import { getSaved } from '@/lib/account';
import { RemoveSavedButton } from '../actions';

export const metadata: Metadata = { title: 'Saved' };

type Props = { searchParams: Promise<{ type?: string; page?: string }> };

const TABS = [
  { type: 'products', label: 'Products' },
  { type: 'companies', label: 'Suppliers' },
] as const;

export default async function SavedPage({ searchParams }: Props) {
  const query = await searchParams;
  const type = query.type === 'companies' ? 'companies' : 'products';
  const page = Math.min(100, Math.max(1, Number(query.page) || 1));
  const { data, meta } = await getSaved(type, page, 24);
  const href = (t: string, p = 1) => `/buyer/saved?type=${t}${p > 1 ? `&page=${p}` : ''}`;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold">Saved</h1>
        <p className="mt-1 text-teal">Products and suppliers you want to come back to.</p>
      </div>
      <nav aria-label="Saved item type">
        <ul className="flex w-max gap-1 rounded-full p-1 shadow-neu-inset">
          {TABS.map((tab) => (
            <li key={tab.type}>
              <Link
                href={href(tab.type)}
                aria-current={tab.type === type ? 'page' : undefined}
                className={cn(
                  'inline-flex rounded-full px-4 py-2 text-sm font-medium',
                  tab.type === type
                    ? 'bg-surface text-navy shadow-neu-raised-sm'
                    : 'text-teal hover:text-navy',
                )}
              >
                {tab.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {data.length === 0 ? (
        <EmptyState
          icon={<Heart />}
          title={type === 'products' ? 'No saved products' : 'No saved suppliers'}
          description="Tap “Save” on a product or supplier page to keep it here."
          action={
            <Link href="/categories" className={buttonClasses({ variant: 'primary' })}>
              Browse categories
            </Link>
          }
        />
      ) : (
        <ul
          className={cn(
            'grid gap-4',
            type === 'products'
              ? 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4'
              : 'sm:grid-cols-2 xl:grid-cols-3',
          )}
        >
          {data.map((item) => (
            <li key={item.id} className="flex flex-col gap-2">
              {item.product ? <ProductTileFor product={item.product} /> : null}
              {item.company ? <CompanyTileFor company={item.company} /> : null}
              <RemoveSavedButton
                type={type}
                id={item.product?.id ?? item.company?.id ?? ''}
                name={item.product?.name ?? item.company?.name ?? 'item'}
              />
            </li>
          ))}
        </ul>
      )}
      <PageLinks page={meta.page} pageCount={meta.pageCount} hrefFor={(p) => href(type, p)} />
    </div>
  );
}
