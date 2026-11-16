import {
  ChipsSkeleton,
  HeadingSkeleton,
  LeadGridSkeleton,
  PublicPageSkeleton,
} from '@/components/loading/skeletons';

export default function Loading() {
  return (
    <PublicPageSkeleton label="Loading buy leads">
      <HeadingSkeleton />
      <ChipsSkeleton />
      <LeadGridSkeleton count={9} />
    </PublicPageSkeleton>
  );
}
