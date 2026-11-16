import {
  HeadingSkeleton,
  ListRowsSkeleton,
  PublicPageSkeleton,
} from '@/components/loading/skeletons';

export default function Loading() {
  return (
    <PublicPageSkeleton label="Loading your messages">
      <HeadingSkeleton subtitle={false} />
      <ListRowsSkeleton rows={7} />
    </PublicPageSkeleton>
  );
}
