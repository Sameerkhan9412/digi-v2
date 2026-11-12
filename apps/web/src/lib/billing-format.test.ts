import { describe, expect, it } from 'vitest';
import { invoicePdfHref, rupees } from './billing-format';

describe('billing format', () => {
  it('shows whole rupees without paise and keeps paise otherwise', () => {
    expect(rupees(1_199_900)).toBe('₹11,999');
    expect(rupees(1_415_882)).toBe('₹14,158.82');
    expect(rupees(12_345_678_900)).toBe('₹12,34,56,789');
  });

  it('downloads invoices through the same-origin proxy', () => {
    expect(invoicePdfHref('inv1')).toBe('/api/bff/api/v1/seller/invoices/inv1/pdf');
  });
});
