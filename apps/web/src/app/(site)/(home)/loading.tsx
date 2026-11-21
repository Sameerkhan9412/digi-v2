import { Skeleton } from '@digimart/ui';
import {
  ChipsSkeleton,
  ProductGridSkeleton,
  PublicPageSkeleton,
  StatTilesSkeleton,
  TileGridSkeleton,
} from '@/components/loading/skeletons';

/** Home: hero banner and the action strip, trust stats, category tiles, a row of products. */
export default function Loading() {
  return (
    <PublicPageSkeleton label="Loading the home page">
      <Skeleton className="aspect-[4/3] max-h-[34rem] w-full sm:aspect-[21/9]" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised-sm">
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      </div>
      <StatTilesSkeleton />
      <ChipsSkeleton count={6} />
      <TileGridSkeleton count={8} />
      <ProductGridSkeleton count={4} />
    </PublicPageSkeleton>
  );
}
