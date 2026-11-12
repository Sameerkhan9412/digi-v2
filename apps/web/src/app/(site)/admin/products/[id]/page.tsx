import { Badge, Card, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { ExternalLink } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AdminHeader, DetailList } from '@/components/admin/list-chrome';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { getAdminProduct } from '@/lib/admin';
import { formatDate, moqText, priceText } from '@/lib/format';
import { FeatureToggle, ProductModeration } from '../product-actions';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await getAdminProduct((await params).id);
  return { title: product?.name ?? 'Product' };
}

export default async function AdminProductPage({ params }: Props) {
  const product = await getAdminProduct((await params).id);
  if (!product) notFound();
  const live = product.status === 'ACTIVE' && product.company.status === 'APPROVED';

  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/products?status=PENDING" className="text-sm text-teal hover:text-navy">
        ← Review queue
      </Link>
      <AdminHeader
        title={product.name}
        description={
          <>
            by{' '}
            <Link href={`/admin/sellers/${product.company.id}`} className="underline">
              {product.company.name}
            </Link>{' '}
            · {product.category.name} · updated {formatDate(product.updatedAt)}
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge kind="product" status={product.status} />
        {product.company.status !== 'APPROVED' ? (
          <StatusBadge kind="company" status={product.company.status} />
        ) : null}
        {product.isFeatured ? <Badge variant="premium">Featured</Badge> : null}
        {live ? (
          <Link
            href={`/product/${product.slug}`}
            className="inline-flex items-center gap-1 text-sm font-semibold text-brand-strong hover:underline"
          >
            Public page <ExternalLink aria-hidden="true" className="size-3.5" />
          </Link>
        ) : null}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-5">
          <Card elevation="raised-sm">
            <h2 className="mb-3 text-lg font-semibold">Images ({product.images.length})</h2>
            {product.images.length > 0 ? (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {product.images.map((image, index) => (
                  <li
                    key={image.url}
                    className="relative aspect-square overflow-hidden rounded-control bg-white shadow-neu-inset"
                  >
                    <a href={image.full} target="_blank" rel="noreferrer">
                      <Image
                        src={image.card}
                        alt={`${product.name}, image ${index + 1}`}
                        fill
                        unoptimized
                        sizes="(min-width: 640px) 25vw, 50vw"
                        className="object-cover"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-danger-strong">No images.</p>
            )}
          </Card>
          <Card elevation="raised-sm">
            <h2 className="mb-2 text-lg font-semibold">Description</h2>
            {product.description ? (
              <p className="whitespace-pre-line text-sm leading-relaxed">{product.description}</p>
            ) : (
              <p className="text-sm text-muted">No description.</p>
            )}
          </Card>
          {product.specs.length > 0 ? (
            <Table caption="Specifications">
              <THead>
                <tr>
                  <Th>Specification</Th>
                  <Th>Value</Th>
                </tr>
              </THead>
              <TBody>
                {product.specs.map((spec) => (
                  <tr key={spec.label}>
                    <Td className="font-medium">{spec.label}</Td>
                    <Td>{spec.value}</Td>
                  </tr>
                ))}
              </TBody>
            </Table>
          ) : null}
        </div>

        <div className="flex flex-col gap-5">
          <Card elevation="raised-sm" className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Moderation</h2>
            {product.rejectionReason ? (
              <p className="rounded-control p-3 text-sm shadow-neu-inset">
                <span className="font-semibold">
                  {product.status === 'REJECTED' ? 'Rejected:' : 'Previously rejected:'}
                </span>{' '}
                {product.rejectionReason}
              </p>
            ) : null}
            <ProductModeration id={product.id} status={product.status} />
            {product.status === 'ACTIVE' ? (
              <FeatureToggle id={product.id} featured={product.isFeatured} />
            ) : null}
          </Card>
          <Card elevation="raised-sm">
            <DetailList
              items={[
                ['Type', product.isService ? 'Service' : 'Product'],
                ['Price', priceText(product) ?? 'Ask for price'],
                ['Minimum order', moqText(product)],
                ['Brand', product.brand],
                ['Views', new Intl.NumberFormat('en-IN').format(product.views)],
                ['First published', product.publishedAt ? formatDate(product.publishedAt) : null],
                ['Created', formatDate(product.createdAt)],
              ]}
            />
          </Card>
        </div>
      </div>
    </div>
  );
}
