import { z } from 'zod';

/**
 * Indian mobile number: accepts "98765 43210", "+91 98765-43210", "09876543210".
 * Output is normalised to E.164: "+919876543210".
 */
export const indianMobileSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(
    z.string().regex(/^(?:\+91|91|0)?[6-9]\d{9}$/, {
      error: 'Enter a valid 10-digit Indian mobile number',
    }),
  )
  .transform((value) => `+91${value.slice(-10)}`);

export const personNameSchema = z
  .string()
  .trim()
  .min(2, { error: 'Name must be at least 2 characters' })
  .max(80, { error: 'Name must be at most 80 characters' })
  .regex(/^[\p{L}\p{M}][\p{L}\p{M}\s.'-]*$/u, {
    error: 'Use letters, spaces, dots and hyphens only',
  });

export const updateMeSchema = z
  .object({
    name: personNameSchema.optional(),
    phone: indianMobileSchema.optional(),
  })
  .refine((value) => value.name !== undefined || value.phone !== undefined, {
    error: 'Provide at least one field to update',
  });
export type UpdateMeInput = z.input<typeof updateMeSchema>;
