import { CmsPageView, cmsMetadata } from '@/components/cms/cms-page';

export const generateMetadata = () => cmsMetadata('grievance');

export default function Page() {
  return <CmsPageView slug="grievance" />;
}
