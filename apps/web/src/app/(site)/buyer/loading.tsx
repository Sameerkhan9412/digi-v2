import {
  DashboardSkeleton,
  HeadingSkeleton,
  ListRowsSkeleton,
} from '@/components/loading/skeletons';

export default function Loading() {
  return (
    <DashboardSkeleton label="Loading your dashboard">
      <HeadingSkeleton />
      <ListRowsSkeleton rows={6} />
    </DashboardSkeleton>
  );
}
