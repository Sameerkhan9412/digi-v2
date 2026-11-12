import { z } from 'zod';
import { paginationQuery } from './common';

/** Strip control characters (keeps newlines and tabs); user text is always rendered escaped. */
const plainText = (min: number, max: number) =>
  z
    .string()
    .transform((value) =>
      // eslint-disable-next-line no-control-regex -- intentionally strips control characters
      value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim(),
    )
    .pipe(z.string().min(min).max(max));

export const createReviewSchema = z.object({
  rating: z.int().min(1).max(5),
  title: plainText(0, 120)
    .optional()
    .transform((value) => (value ? value : undefined)),
  comment: plainText(10, 2000),
});
export type CreateReviewInput = z.input<typeof createReviewSchema>;

export const reviewListQuerySchema = z.object({ ...paginationQuery });

export const reviewSchema = z.object({
  id: z.string(),
  rating: z.int(),
  title: z.string().nullable(),
  comment: z.string().nullable(),
  createdAt: z.iso.datetime(),
  /** "Priya S." — never the full name or contact details. */
  authorName: z.string(),
  /** Present on company-level review lists. */
  product: z.object({ name: z.string(), slug: z.string() }).nullable(),
});
export type Review = z.output<typeof reviewSchema>;

export const reviewListSchema = z.array(reviewSchema);
