import type { Metadata } from 'next';
import { AdminHeader } from '@/components/admin/list-chrome';
import { getAdminCategories } from '@/lib/admin';
import { CategoryTree } from './category-tree';

export const metadata: Metadata = { title: 'Categories' };

export default async function AdminCategoriesPage() {
  const categories = await getAdminCategories();
  const top = categories.filter((c) => !c.parentId).length;
  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title="Categories"
        description={`${top} top-level categories and ${categories.length - top} subcategories. Products are listed in subcategories.`}
      />
      <CategoryTree categories={categories} />
    </div>
  );
}
