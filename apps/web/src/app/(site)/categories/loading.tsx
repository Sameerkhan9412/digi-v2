import {
  HeadingSkeleton,
  PublicPageSkeleton,
  TileGridSkeleton,
} from '@/components/loading/skeletons';

export default function Loading() {
  return (
    <PublicPageSkeleton label="Loading categories">
      <HeadingSkeleton />
      <TileGridSkeleton count={12} />
    </PublicPageSkeleton>
  );
}
