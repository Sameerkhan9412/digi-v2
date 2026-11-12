import { Badge, EmptyState, Rating, Select, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { Star } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminHeader, FilterTabs, ListSearch } from '@/components/admin/list-chrome';
import { PageLinks } from '@/components/catalog/page-links';
import { getAdminReviews } from '@/lib/admin';
import { formatDate } from '@/lib/format';
import { enumParam, hrefWith, pageParam, type SearchParams, textParam } from '@/lib/list-params';
import { ReviewToggle } from './review-toggle';

export const metadata: Metadata = { title: 'Reviews' };

const RATINGS = ['1', '2', '3', '4', '5'] as const;

export default async function AdminReviewsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const hidden = enumParam(params, 'hidden', ['true', 'false'] as const);
  const rating = enumParam(params, 'rating', RATINGS);
  const q = textParam(params, 'q');
  const page = pageParam(params);
  const { data, meta } = await getAdminReviews({
    hidden,
    rating: rating ? Number(rating) : undefined,
    q,
    page,
    limit: 20,
    // Low ratings first: that is where abuse and disputes are.
    sort: hidden === 'true' ? 'newest' : 'lowest',
  });
  const href = (next: { hidden?: string; page?: number }) =>
    hrefWith('/admin/reviews', { hidden: next.hidden, rating, q, page: next.page });

  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title="Reviews"
        description="Hide abusive, fake or off-topic reviews. Hidden reviews stop counting in ratings at once."
      />
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <FilterTabs
          label="Filter reviews"
          tabs={[
            { label: 'Visible', href: href({ hidden: 'false' }), active: hidden === 'false' },
            { label: 'Hidden', href: href({ hidden: 'true' }), active: hidden === 'true' },
            { label: 'All', href: href({}), active: hidden === undefined },
          ]}
        />
        <ListSearch
          label="Search reviews"
          placeholder="Text, product or reviewer email"
          value={q}
          keep={{ hidden }}
        >
          <Select
            label="Rating"
            hideLabel
            name="rating"
            defaultValue={rating ?? ''}
            options={[
              { value: '', label: 'Any rating' },
              ...RATINGS.map((r) => ({ value: r, label: `${r} star${r === '1' ? '' : 's'}` })),
            ]}
          />
        </ListSearch>
      </div>

      {data.length === 0 ? (
        <EmptyState icon={<Star />} title="No reviews match" description="Try another filter." />
      ) : (
        <Table caption="Reviews">
          <THead>
            <tr>
              <Th>Review</Th>
              <Th>Product</Th>
              <Th>Reviewer</Th>
              <Th>Date</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {data.map((review) => (
              <tr key={review.id} className="align-top">
                <Td className="min-w-72">
                  <Rating value={review.rating} size="sm" />
                  {review.title ? (
                    <span className="mt-1 block font-medium">{review.title}</span>
                  ) : null}
                  <span className="mt-1 block max-w-prose whitespace-pre-line text-sm">
                    {review.comment}
                  </span>
                  {review.isHidden ? <Badge variant="danger">Hidden</Badge> : null}
                </Td>
                <Td>
                  <Link
                    href={`/product/${review.product.slug}`}
                    className="hover:text-brand-strong"
                  >
                    {review.product.name}
                  </Link>
                  <span className="block text-xs text-muted">{review.company.name}</span>
                </Td>
                <Td>
                  <span className="block">{review.author.name ?? '—'}</span>
                  <span className="block text-xs text-muted">{review.author.email}</span>
                </Td>
                <Td className="whitespace-nowrap text-muted">{formatDate(review.createdAt)}</Td>
                <Td>
                  <ReviewToggle id={review.id} hidden={review.isHidden} />
                </Td>
              </tr>
            ))}
          </TBody>
        </Table>
      )}
      <PageLinks
        page={meta.page}
        pageCount={meta.pageCount}
        hrefFor={(p) => href({ hidden, page: p })}
      />
    </div>
  );
}
