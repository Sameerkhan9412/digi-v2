import type { Metadata } from 'next';
import Link from 'next/link';
import { ProductForm } from '@/components/seller/product-form';
import { getSellerCategories } from '@/lib/seller';

export const metadata: Metadata = { title: 'Add product' };

export default async function NewProductPage() {
  const categories = await getSellerCategories();
  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/seller/products"
        className="text-sm font-medium text-brand-strong hover:underline"
      >
        ← Products
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">Add a product or service</h1>
        <p className="mt-1 text-teal">
          Clear photos, a price range and specifications bring the most enquiries.
        </p>
      </div>
      <ProductForm categories={categories} />
    </div>
  );
}
