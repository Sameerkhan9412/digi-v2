import type { Metadata } from 'next';
import Link from 'next/link';
import { getSellerCategories } from '@/lib/seller';
import { BulkImport } from './bulk-import';

export const metadata: Metadata = { title: 'Bulk upload products' };

export default async function BulkImportPage() {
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
        <h1 className="text-2xl font-semibold">Bulk upload products</h1>
        <p className="mt-1 text-teal">
          Add many products at once from a spreadsheet. We check every row first and add the good
          ones as drafts.
        </p>
      </div>
      <BulkImport categories={categories} />
    </div>
  );
}
