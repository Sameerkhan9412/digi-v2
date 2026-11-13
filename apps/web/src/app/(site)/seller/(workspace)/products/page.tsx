import {
  Badge,
  Button,
  buttonClasses,
  cn,
  EmptyState,
  Input,
  Table,
  TBody,
  Td,
  Th,
  THead,
} from '@digimart/ui';
import { Package, Plus, Search, Upload } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { NoImage } from '@/components/catalog/grids';
import { PageLinks } from '@/components/catalog/page-links';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { formatDate, priceText } from '@/lib/format';
import { getSellerProducts } from '@/lib/seller';
import { ProductActions } from './product-actions';

export const metadata: Metadata = { title: 'Products' };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const TABS = [
  { value: undefined, label: 'All' },
  { value: 'ACTIVE', label: 'Live' },
  { value: 'DRAFT', label: 'Drafts' },
  { value: 'PENDING', label: 'In review' },
  { value: 'REJECTED', label: 'Rejected' },
] as const;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function SellerProductsPage({ searchParams }: Props) {
  const query = await searchParams;
  const status = TABS.find((tab) => tab.value === one(query.status))?.value;
  const q = one(query.q)?.trim().slice(0, 120) || undefined;
  const page = Math.min(100, Math.max(1, Number(one(query.page)) || 1));
  const { data, meta } = await getSellerProducts({ status, q, page, limit: 20 });

  const href = (next: { status?: string; page?: number }) => {
    const params = new URLSearchParams();
    if (next.status) params.set('status', next.status);
    if (q) params.set('q', q);
    if (next.page && next.page > 1) params.set('page', String(next.page));
    const qs = params.toString();
    return qs ? `/seller/products?${qs}` : '/seller/products';
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Products</h1>
          <p className="mt-1 text-teal">
            {new Intl.NumberFormat('en-IN').format(meta.total)}{' '}
            {meta.total === 1 ? 'listing' : 'listings'}
            {status ? ' in this view' : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/seller/products/import" className={buttonClasses({ variant: 'neutral' })}>
            <Upload aria-hidden="true" className="size-4" />
            Bulk upload
          </Link>
          <Link href="/seller/products/new" className={buttonClasses({ variant: 'accent' })}>
            <Plus aria-hidden="true" className="size-4" />
            Add product
          </Link>
        </div>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <nav aria-label="Filter by status" className="overflow-x-auto">
          <ul className="flex w-max gap-1 rounded-full p-1 shadow-neu-inset">
            {TABS.map((tab) => (
              <li key={tab.label}>
                <Link
                  href={href({ status: tab.value })}
                  aria-current={tab.value === status ? 'page' : undefined}
                  className={cn(
                    'inline-flex rounded-full px-4 py-2 text-sm font-medium',
                    tab.value === status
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
        <form method="get" role="search" className="flex items-end gap-2">
          {status ? <input type="hidden" name="status" value={status} /> : null}
          <Input
            label="Search products"
            hideLabel
            name="q"
            defaultValue={q}
            placeholder="Search by name or brand"
            leftIcon={<Search aria-hidden="true" className="size-4" />}
          />
          <Button type="submit" size="md">
            Search
          </Button>
        </form>
      </div>

      {data.length === 0 ? (
        <EmptyState
          icon={<Package />}
          title={q || status ? 'No products match' : 'Add your first product'}
          description={
            q || status
              ? 'Try another search or status.'
              : 'Products with 3+ photos, a price range and specifications get the most enquiries.'
          }
          action={
            <Link href="/seller/products/new" className={buttonClasses({ variant: 'accent' })}>
              Add product
            </Link>
          }
        />
      ) : (
        <Table caption="Your products">
          <THead>
            <tr>
              <Th>Product</Th>
              <Th>Category</Th>
              <Th>Price</Th>
              <Th>Status</Th>
              <Th className="text-right">Views</Th>
              <Th>Updated</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {data.map((product) => (
              <tr key={product.id}>
                <Td>
                  <div className="flex min-w-60 items-center gap-3">
                    <span className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-control bg-white shadow-neu-inset">
                      {product.image ? (
                        <Image
                          src={product.image.thumb}
                          alt=""
                          fill
                          unoptimized
                          sizes="48px"
                          className="object-cover"
                        />
                      ) : (
                        <NoImage />
                      )}
                    </span>
                    <span className="min-w-0">
                      <Link
                        href={`/seller/products/${product.id}`}
                        className="font-medium hover:text-brand-strong"
                      >
                        {product.name}
                      </Link>
                      {product.isFeatured ? (
                        <Badge variant="premium" className="ml-2">
                          Featured
                        </Badge>
                      ) : null}
                      {product.rejectionReason && product.status !== 'ACTIVE' ? (
                        <span className="block text-xs text-danger-strong">
                          {product.rejectionReason}
                        </span>
                      ) : null}
                    </span>
                  </div>
                </Td>
                <Td className="whitespace-nowrap">{product.category.name}</Td>
                <Td className="whitespace-nowrap">
                  {priceText(product) ?? <span className="text-muted">Ask for price</span>}
                </Td>
                <Td>
                  <StatusBadge kind="product" status={product.status} />
                </Td>
                <Td className="text-right">
                  {new Intl.NumberFormat('en-IN').format(product.views)}
                </Td>
                <Td className="whitespace-nowrap text-muted">{formatDate(product.updatedAt)}</Td>
                <Td>
                  <ProductActions
                    id={product.id}
                    name={product.name}
                    slug={product.slug}
                    live={product.status === 'ACTIVE'}
                    featured={product.isFeatured}
                  />
                </Td>
              </tr>
            ))}
          </TBody>
        </Table>
      )}
      <PageLinks
        page={meta.page}
        pageCount={meta.pageCount}
        hrefFor={(p) => href({ status, page: p })}
      />
    </div>
  );
}
