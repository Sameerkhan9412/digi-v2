import { ListingSkeleton, PublicPageSkeleton } from '@/components/loading/skeletons';

export default function Loading() {
  return (
    <PublicPageSkeleton label="Loading search results">
      <ListingSkeleton />
    </PublicPageSkeleton>
  );
}
