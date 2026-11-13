import { APP_NAME } from '@digimart/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { CmsPageView } from '@/components/cms/cms-page';
import { getCmsPage } from '@/lib/catalog';

export const metadata: Metadata = {
  title: 'Careers',
  description: `Work with ${APP_NAME}: open roles and how to reach our hiring team.`,
  alternates: { canonical: '/careers' },
};

/**
 * Admins can publish a "careers" page in the CMS (/admin/pages). Until one exists, this shows
 * a short notice instead of a 404, because the footer links here.
 */
export default async function CareersPage() {
  const page = await getCmsPage('careers');
  if (page) return <CmsPageView slug="careers" />;
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Breadcrumbs items={[{ name: 'Careers', path: '/careers' }]} />
      <article className="mt-5 rounded-card bg-surface p-6 shadow-neu-raised-sm sm:p-10">
        <h1 className="text-3xl font-semibold">Careers at {APP_NAME}</h1>
        <p className="mt-4 text-teal">
          We have no open roles listed right now. We are building a marketplace for Indian
          manufacturers, exporters and suppliers, and we are always glad to hear from people who
          care about trade, product and engineering.
        </p>
        <p className="mt-3 text-teal">
          Write to us through the{' '}
          <Link href="/contact" className="font-medium text-brand-strong hover:underline">
            contact page
          </Link>{' '}
          and tell us what you would like to work on.
        </p>
      </article>
    </div>
  );
}
