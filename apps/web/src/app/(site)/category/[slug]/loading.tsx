import { ListingSkeleton, PublicPageSkeleton } from '@/components/loading/skeletons';

export default function Loading() {
  return (
    <PublicPageSkeleton label="Loading the category">
      <ListingSkeleton chips />
    </PublicPageSkeleton>
  );
}
