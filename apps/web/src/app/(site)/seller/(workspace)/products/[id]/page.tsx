import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductForm } from '@/components/seller/product-form';
import { getSellerCategories, getSellerProduct } from '@/lib/seller';

export const metadata: Metadata = { title: 'Edit product' };

type Props = { params: Promise<{ id: string }> };

export default async function EditProductPage({ params }: Props) {
  const { id } = await params;
  const [product, categories] = await Promise.all([getSellerProduct(id), getSellerCategories()]);
  if (!product) notFound();
  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/seller/products"
        className="text-sm font-medium text-brand-strong hover:underline"
      >
        ← Products
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">{product.name}</h1>
        {product.status === 'ACTIVE' ? (
          <Link
            href={`/product/${product.slug}`}
            className="text-sm font-medium text-brand-strong hover:underline"
          >
            View live page
          </Link>
        ) : null}
      </div>
      {/* key: a fresh form after save/refresh reflects the stored product */}
      <ProductForm key={product.updatedAt} categories={categories} product={product} />
    </div>
  );
}
