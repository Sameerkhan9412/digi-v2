import {
  DashboardSkeleton,
  HeadingSkeleton,
  StatTilesSkeleton,
  TableSkeleton,
} from '@/components/loading/skeletons';

export default function Loading() {
  return (
    <DashboardSkeleton label="Loading the admin panel">
      <HeadingSkeleton />
      <StatTilesSkeleton />
      <TableSkeleton rows={8} columns={5} />
    </DashboardSkeleton>
  );
}
