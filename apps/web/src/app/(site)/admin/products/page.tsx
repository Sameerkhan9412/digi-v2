import { Badge, EmptyState, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { Package } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { AdminHeader, FilterTabs, ListSearch } from '@/components/admin/list-chrome';
import { NoImage } from '@/components/catalog/grids';
import { PageLinks } from '@/components/catalog/page-links';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { getAdminProducts } from '@/lib/admin';
import { formatDate, priceText } from '@/lib/format';
import { enumParam, hrefWith, pageParam, type SearchParams, textParam } from '@/lib/list-params';
import { ProductRowActions } from './product-actions';

export const metadata: Metadata = { title: 'Products' };

const STATUSES = ['PENDING', 'ACTIVE', 'REJECTED', 'DRAFT'] as const;
const TABS = [
  { status: 'PENDING', label: 'Awaiting review' },
  { status: 'ACTIVE', label: 'Live' },
  { status: 'REJECTED', label: 'Rejected' },
  { status: 'DRAFT', label: 'Drafts' },
  { status: undefined, label: 'All' },
] as const;

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const status = enumParam(params, 'status', STATUSES);
  const q = textParam(params, 'q');
  const companyId = textParam(params, 'companyId', 40);
  const featured = enumParam(params, 'featured', ['true'] as const);
  const page = pageParam(params);
  const [{ data, meta }, pending] = await Promise.all([
    getAdminProducts({
      status,
      q,
      companyId,
      featured,
      page,
      limit: 20,
      // The review queue is first come, first served.
      sort: status === 'PENDING' ? 'oldest' : 'updated',
    }),
    getAdminProducts({ status: 'PENDING', limit: 1 }),
  ]);
  const href = (next: { status?: string; page?: number; featured?: string }) =>
    hrefWith('/admin/products', {
      status: next.status,
      q,
      companyId,
      featured: next.featured,
      page: next.page,
    });

  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title="Products"
        description={
          <>
            {new Intl.NumberFormat('en-IN').format(meta.total)} in this view
            {companyId ? (
              <>
                {' · '}
                <Link href={href({ status })} className="underline">
                  show all sellers
                </Link>
              </>
            ) : null}
          </>
        }
        actions={
          <Link
            href={href({ status: 'ACTIVE', featured: featured ? undefined : 'true' })}
            className="text-sm font-semibold text-brand-strong hover:underline"
          >
            {featured ? 'Show all live products' : 'Show featured only'}
          </Link>
        }
      />
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <FilterTabs
          label="Filter products by status"
          tabs={TABS.map((tab) => ({
            label: tab.label,
            href: href({ status: tab.status }),
            active: tab.status === status && !featured,
            count: tab.status === 'PENDING' ? pending.meta.total : undefined,
          }))}
        />
        <ListSearch
          label="Search products"
          placeholder="Product, brand or seller"
          value={q}
          keep={{ status, companyId, featured }}
        />
      </div>

      {data.length === 0 ? (
        <EmptyState
          icon={<Package />}
          title={status === 'PENDING' && !q ? 'Nothing to review' : 'No products match'}
          description={
            status === 'PENDING' && !q
              ? 'Products resubmitted after a rejection appear here.'
              : 'Try another search or status.'
          }
        />
      ) : (
        <Table caption="Products">
          <THead>
            <tr>
              <Th>Product</Th>
              <Th>Seller</Th>
              <Th>Category</Th>
              <Th>Price</Th>
              <Th>Status</Th>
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
                        href={`/admin/products/${product.id}`}
                        className="font-medium hover:text-brand-strong"
                      >
                        {product.name}
                      </Link>
                      {product.isFeatured ? (
                        <Badge variant="premium" className="ml-2">
                          Featured
                        </Badge>
                      ) : null}
                      {product.rejectionReason ? (
                        <span className="block text-xs text-danger-strong">
                          {product.status === 'PENDING' ? 'Was rejected: ' : ''}
                          {product.rejectionReason}
                        </span>
                      ) : null}
                    </span>
                  </div>
                </Td>
                <Td>
                  <Link
                    href={`/admin/sellers/${product.company.id}`}
                    className="hover:text-brand-strong"
                  >
                    {product.company.name}
                  </Link>
                  {product.company.status !== 'APPROVED' ? (
                    <span className="block">
                      <StatusBadge kind="company" status={product.company.status} />
                    </span>
                  ) : null}
                </Td>
                <Td className="whitespace-nowrap">{product.category.name}</Td>
                <Td className="whitespace-nowrap">
                  {priceText(product) ?? <span className="text-muted">Ask for price</span>}
                </Td>
                <Td>
                  <StatusBadge kind="product" status={product.status} />
                </Td>
                <Td className="whitespace-nowrap text-muted">{formatDate(product.updatedAt)}</Td>
                <Td>
                  <ProductRowActions
                    id={product.id}
                    status={product.status}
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
        hrefFor={(p) => href({ status, featured, page: p })}
      />
    </div>
  );
}
