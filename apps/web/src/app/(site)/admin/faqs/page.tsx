import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminHeader, FilterTabs } from '@/components/admin/list-chrome';
import { getAdminFaqs } from '@/lib/admin';
import { enumParam, type SearchParams } from '@/lib/list-params';
import { AUDIENCE_LABEL } from './constants';
import { FaqsManager } from './faqs-manager';

export const metadata: Metadata = { title: 'Help FAQs' };

const AUDIENCES = ['BUYER', 'SELLER', 'GENERAL'] as const;

export default async function AdminFaqsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const audience = enumParam(await searchParams, 'section', AUDIENCES) ?? 'BUYER';
  const faqs = await getAdminFaqs();
  const items = faqs
    .filter((faq) => faq.audience === audience)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title="Help FAQs"
        description={
          <>
            Questions and answers on the public{' '}
            <Link href="/help" className="underline">
              Help page
            </Link>
            , in three sections.
          </>
        }
      />
      <FilterTabs
        label="FAQ sections"
        tabs={AUDIENCES.map((value) => ({
          label: `For ${AUDIENCE_LABEL[value].toLowerCase()}`,
          href: `/admin/faqs?section=${value}`,
          active: value === audience,
        }))}
      />
      <FaqsManager key={audience} audience={audience} items={items} />
    </div>
  );
}
