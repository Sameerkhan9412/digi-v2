import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { getCmsPage } from '@/lib/catalog';
import { formatDate } from '@/lib/format';
import { Markdown } from './markdown';

export async function cmsMetadata(slug: string): Promise<Metadata> {
  const page = await getCmsPage(slug);
  if (!page) return { title: 'Page not found' };
  return {
    title: page.title,
    description: page.metaDescription ?? undefined,
    alternates: { canonical: `/${slug}` },
  };
}

/** Static pages managed in the admin CMS (about, contact, terms, privacy, grievance). */
export async function CmsPageView({ slug }: { slug: string }) {
  const page = await getCmsPage(slug);
  if (!page) notFound();
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Breadcrumbs items={[{ name: page.title, path: `/${slug}` }]} />
      <article className="mt-5 rounded-card bg-surface p-6 shadow-neu-raised-sm sm:p-10">
        <h1 className="text-3xl font-semibold">{page.title}</h1>
        <p className="mt-1 text-sm text-muted">
          Last updated <time dateTime={page.updatedAt}>{formatDate(page.updatedAt)}</time>
        </p>
        <div className="mt-6">
          {/* The body usually repeats the title as its first heading; skip it. */}
          <Markdown source={page.body.replace(/^#\s+.*\n+/, '')} />
        </div>
      </article>
    </div>
  );
}
