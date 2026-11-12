import { describe, expect, it } from 'vitest';
import { otpVerifySchema, otpRequestSchema } from './auth';
import { createReviewSchema } from './review';
import { indianMobileSchema, updateMeSchema } from './user';

describe('auth schemas', () => {
  it('normalises email', () => {
    expect(otpRequestSchema.parse({ email: '  Priya.Sharma@Example.COM ' })).toEqual({
      email: 'priya.sharma@example.com',
    });
  });

  it('rejects invalid emails and codes', () => {
    expect(otpRequestSchema.safeParse({ email: 'not-an-email' }).success).toBe(false);
    expect(otpVerifySchema.safeParse({ email: 'a@b.in', code: '12345' }).success).toBe(false);
    expect(otpVerifySchema.safeParse({ email: 'a@b.in', code: '12a456' }).success).toBe(false);
  });

  it('defaults the platform to WEB', () => {
    expect(otpVerifySchema.parse({ email: 'a@b.in', code: '123456' }).platform).toBe('WEB');
  });
});

describe('indianMobileSchema', () => {
  it.each(['9876543210', '+91 98765 43210', '+91-98765-43210', '09876543210', '919876543210'])(
    'normalises %s to E.164',
    (input) => {
      expect(indianMobileSchema.parse(input)).toBe('+919876543210');
    },
  );

  it.each(['12345', '5876543210', '+1 2025550123', '98765432101'])('rejects %s', (input) => {
    expect(indianMobileSchema.safeParse(input).success).toBe(false);
  });
});

describe('updateMeSchema', () => {
  it('requires at least one field', () => {
    expect(updateMeSchema.safeParse({}).success).toBe(false);
  });

  it('accepts Indian names with dots and Devanagari', () => {
    expect(updateMeSchema.parse({ name: 'R. K. Gupta' }).name).toBe('R. K. Gupta');
    expect(updateMeSchema.parse({ name: 'प्रिया शर्मा' }).name).toBe('प्रिया शर्मा');
  });
});

describe('createReviewSchema', () => {
  it('strips control characters but keeps newlines', () => {
    const bell = String.fromCharCode(7);
    const nul = String.fromCharCode(0);
    const parsed = createReviewSchema.parse({
      rating: 5,
      comment: `Great${bell} quality${nul}\nWill reorder.`,
    });
    expect(parsed.comment).toBe('Great quality\nWill reorder.');
  });

  it('enforces rating 1-5 and a 10-character comment', () => {
    expect(createReviewSchema.safeParse({ rating: 0, comment: 'long enough text' }).success).toBe(
      false,
    );
    expect(createReviewSchema.safeParse({ rating: 3, comment: 'short' }).success).toBe(false);
    expect(
      createReviewSchema.parse({ rating: 3, title: '', comment: 'long enough text' }).title,
    ).toBeUndefined();
  });
});
