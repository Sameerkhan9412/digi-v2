import { CompanyProfileSkeleton, PublicPageSkeleton } from '@/components/loading/skeletons';

export default function Loading() {
  return (
    <PublicPageSkeleton label="Loading the company">
      <CompanyProfileSkeleton />
    </PublicPageSkeleton>
  );
}
