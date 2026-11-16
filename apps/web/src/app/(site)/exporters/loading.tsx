import {
  ChipsSkeleton,
  CompanyGridSkeleton,
  HeadingSkeleton,
  PublicPageSkeleton,
} from '@/components/loading/skeletons';

export default function Loading() {
  return (
    <PublicPageSkeleton label="Loading exporters">
      <HeadingSkeleton />
      <ChipsSkeleton count={8} />
      <CompanyGridSkeleton count={9} />
    </PublicPageSkeleton>
  );
}
