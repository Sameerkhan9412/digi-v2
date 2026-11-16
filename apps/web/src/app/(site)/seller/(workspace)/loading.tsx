import {
  DashboardSkeleton,
  HeadingSkeleton,
  StatTilesSkeleton,
  TableSkeleton,
} from '@/components/loading/skeletons';

/** Every seller workspace page: the sidebar stays, the content shows a heading, tiles and a table. */
export default function Loading() {
  return (
    <DashboardSkeleton label="Loading your workspace">
      <HeadingSkeleton />
      <StatTilesSkeleton />
      <TableSkeleton rows={6} columns={5} />
    </DashboardSkeleton>
  );
}
