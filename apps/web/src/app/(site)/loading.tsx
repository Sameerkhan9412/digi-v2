import { ArticleSkeleton, PublicPageSkeleton } from '@/components/loading/skeletons';

/** Fallback for every public page without a loading state of its own (CMS, help, pricing...). */
export default function Loading() {
  return (
    <PublicPageSkeleton label="Loading page">
      <ArticleSkeleton />
    </PublicPageSkeleton>
  );
}
