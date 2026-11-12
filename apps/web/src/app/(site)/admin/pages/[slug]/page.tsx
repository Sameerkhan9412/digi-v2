import { ExternalLink } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AdminHeader } from '@/components/admin/list-chrome';
import { getAdminPage } from '@/lib/admin';
import { formatDate } from '@/lib/format';
import { PageEditor } from './page-editor';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await getAdminPage((await params).slug);
  return { title: page ? `Edit ${page.title}` : 'Page' };
}

export default async function AdminPageEditPage({ params }: Props) {
  const page = await getAdminPage((await params).slug);
  if (!page) notFound();
  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/pages" className="text-sm text-teal hover:text-navy">
        ← All pages
      </Link>
      <AdminHeader
        title={page.title}
        description={`Last updated ${formatDate(page.updatedAt)}`}
        actions={
          page.isPublished ? (
            <Link
              href={`/${page.slug}`}
              className="inline-flex items-center gap-1 text-sm font-semibold text-brand-strong hover:underline"
            >
              View /{page.slug} <ExternalLink aria-hidden="true" className="size-3.5" />
            </Link>
          ) : null
        }
      />
      <PageEditor key={page.updatedAt} page={page} />
    </div>
  );
}
