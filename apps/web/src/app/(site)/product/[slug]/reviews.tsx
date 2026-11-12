'use client';

import { createReviewSchema } from '@digimart/shared';
import {
  Button,
  buttonClasses,
  Input,
  Rating,
  RatingInput,
  Textarea,
  useToast,
} from '@digimart/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import type { Review } from '@/lib/catalog';
import { formatDate } from '@/lib/format';

export function ReviewItem({ review }: { review: Review }) {
  return (
    <li className="border-b border-shadow-dark py-5 last:border-b-0">
      <div className="flex flex-wrap items-center gap-3">
        <Rating value={review.rating} size="sm" />
        {review.title ? <p className="font-semibold text-navy">{review.title}</p> : null}
      </div>
      {review.comment ? (
        <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed">{review.comment}</p>
      ) : null}
      <p className="mt-2 text-xs text-muted">
        {review.authorName} ·{' '}
        <time dateTime={review.createdAt}>{formatDate(review.createdAt)}</time>
        {review.product ? (
          <>
            {' '}
            · on{' '}
            <Link href={`/product/${review.product.slug}`} className="text-teal underline">
              {review.product.name}
            </Link>
          </>
        ) : null}
      </p>
    </li>
  );
}

/** Server-rendered first page plus "Load more" fetched directly from the public API. */
export function ReviewList({
  initial,
  total,
  apiUrl,
  productId,
}: {
  initial: Review[];
  total: number;
  apiUrl: string;
  productId: string;
}) {
  const [reviews, setReviews] = useState(initial);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMore = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `${apiUrl}/api/v1/products/${productId}/reviews?page=${page + 1}&limit=5`,
      );
      if (!response.ok) throw new Error();
      const body = (await response.json()) as { data: Review[] };
      setReviews((all) => [...all, ...body.data.filter((r) => !all.some((a) => a.id === r.id))]);
      setPage((p) => p + 1);
    } catch {
      setError('Could not load more reviews. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <ul>
        {reviews.map((review) => (
          <ReviewItem key={review.id} review={review} />
        ))}
      </ul>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger-strong">
          {error}
        </p>
      ) : null}
      {reviews.length < total ? (
        <div className="mt-4 flex flex-col items-center gap-2">
          <p className="text-sm text-muted">
            Showing {reviews.length} of {total}
          </p>
          <Button onClick={() => void loadMore()} loading={loading} loadingLabel="Loading reviews">
            Load more reviews
          </Button>
        </div>
      ) : null}
    </div>
  );
}

type FieldErrors = Partial<Record<'rating' | 'title' | 'comment', string>>;

export function ReviewForm({
  productId,
  slug,
  signedIn,
  loginHref,
}: {
  productId: string;
  slug: string;
  signedIn: boolean;
  loginHref: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [rating, setRating] = useState(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  if (!signedIn) {
    return (
      <div className="rounded-card p-5 shadow-neu-inset">
        <p className="text-sm text-teal">Bought this product? Sign in to share your experience.</p>
        <Link
          href={loginHref}
          className={buttonClasses({ variant: 'primary', size: 'sm', className: 'mt-3' })}
        >
          Sign in to write a review
        </Link>
      </div>
    );
  }
  if (done) {
    return (
      <p role="status" className="rounded-card p-5 text-sm text-brand-strong shadow-neu-inset">
        Thank you! Your review has been published.
      </p>
    );
  }

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (key: string) => {
      const value = form.get(key);
      return typeof value === 'string' ? value : '';
    };
    const input = { rating, title: text('title') || undefined, comment: text('comment') };
    const parsed = createReviewSchema.safeParse(input);
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if ((key === 'rating' || key === 'title' || key === 'comment') && !next[key]) {
          next[key] =
            key === 'rating'
              ? 'Choose a rating from 1 to 5 stars'
              : key === 'comment'
                ? 'Write at least 10 characters'
                : issue.message;
        }
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setPending(true);
    try {
      const response = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ productId, slug, ...input }),
      });
      const json = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!response.ok) {
        toast.show({
          title: 'Could not publish your review',
          description: json.error?.message,
          variant: 'error',
        });
        return;
      }
      setDone(true);
      toast.show({ title: 'Review published', variant: 'success' });
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      className="flex flex-col gap-4 rounded-card p-5 shadow-neu-inset"
    >
      <h3 className="font-semibold">Write a review</h3>
      <RatingInput
        label="Your rating"
        name="rating"
        value={rating}
        onChange={setRating}
        error={errors.rating}
      />
      <Input label="Title (optional)" name="title" maxLength={120} error={errors.title} />
      <Textarea
        label="Your review"
        name="comment"
        required
        minLength={10}
        maxLength={2000}
        rows={4}
        error={errors.comment}
        hint="Quality, packaging, delivery and communication."
      />
      <Button
        type="submit"
        variant="primary"
        loading={pending}
        loadingLabel="Publishing review"
        className="self-start"
      >
        Publish review
      </Button>
    </form>
  );
}
