import { ProductDetailSkeleton, PublicPageSkeleton } from '@/components/loading/skeletons';

export default function Loading() {
  return (
    <PublicPageSkeleton label="Loading the product">
      <ProductDetailSkeleton />
    </PublicPageSkeleton>
  );
}
