import { ProductStatus } from '@prisma/client';
import { startOfMonthInIndia } from '../common/time';
import { publishedStatus } from './seller-products.service';

describe('publishedStatus', () => {
  it('puts drafts and live products live', () => {
    expect(publishedStatus({ status: ProductStatus.DRAFT, rejectionReason: null })).toBe('ACTIVE');
    expect(publishedStatus({ status: ProductStatus.ACTIVE, rejectionReason: null })).toBe('ACTIVE');
  });

  it('never lets a rejected or queued product skip review', () => {
    expect(publishedStatus({ status: ProductStatus.REJECTED, rejectionReason: 'Blurry' })).toBe(
      'PENDING',
    );
    // Unpublished to a draft after rejection: the reason is remembered.
    expect(publishedStatus({ status: ProductStatus.DRAFT, rejectionReason: 'Blurry' })).toBe(
      'PENDING',
    );
    expect(publishedStatus({ status: ProductStatus.PENDING, rejectionReason: null })).toBe(
      'PENDING',
    );
  });
});

describe('startOfMonthInIndia', () => {
  it('uses the IST calendar month', () => {
    // 1 Dec 00:30 IST is still 30 Nov in UTC.
    expect(startOfMonthInIndia(new Date('2026-11-30T19:00:00Z')).toISOString()).toBe(
      '2026-11-30T18:30:00.000Z',
    );
    expect(startOfMonthInIndia(new Date('2026-11-15T10:00:00Z')).toISOString()).toBe(
      '2026-10-31T18:30:00.000Z',
    );
    expect(startOfMonthInIndia(new Date('2027-01-01T00:00:00Z')).toISOString()).toBe(
      '2026-12-31T18:30:00.000Z',
    );
  });
});
