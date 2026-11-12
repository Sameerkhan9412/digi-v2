import { Badge, EmptyState, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { FileText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminHeader } from '@/components/admin/list-chrome';
import { getAdminPages } from '@/lib/admin';
import { formatDate } from '@/lib/format';

export const metadata: Metadata = { title: 'Pages' };

export default async function AdminPagesPage() {
  const pages = await getAdminPages();
  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title="Pages"
        description={
          <>
            Static pages linked from the footer. Help-centre questions are edited under{' '}
            <Link href="/admin/faqs" className="underline">
              Help FAQs
            </Link>
            .
          </>
        }
      />
      {pages.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title="No pages"
          description="Run the seed to create them."
        />
      ) : (
        <Table caption="Static pages">
          <THead>
            <tr>
              <Th>Page</Th>
              <Th>Address</Th>
              <Th>Status</Th>
              <Th>Last updated</Th>
            </tr>
          </THead>
          <TBody>
            {pages.map((page) => (
              <tr key={page.slug}>
                <Td>
                  <Link
                    href={`/admin/pages/${page.slug}`}
                    className="font-medium hover:text-brand-strong"
                  >
                    {page.title}
                  </Link>
                </Td>
                <Td>
                  <code className="text-xs">/{page.slug}</code>
                </Td>
                <Td>
                  {page.isPublished ? (
                    <Badge variant="success">Published</Badge>
                  ) : (
                    <Badge variant="warning">Hidden</Badge>
                  )}
                </Td>
                <Td className="whitespace-nowrap text-muted">{formatDate(page.updatedAt)}</Td>
              </tr>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
