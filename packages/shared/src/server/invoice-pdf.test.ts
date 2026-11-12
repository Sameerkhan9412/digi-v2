import { describe, expect, it } from 'vitest';
import { gstBreakdown, type InvoiceDocument } from '../billing';
import { renderInvoicePdf } from './invoice-pdf';

const sample = (overrides: Partial<InvoiceDocument> = {}): InvoiceDocument => {
  const gst = gstBreakdown(2_499_900 - 657_479, false);
  return {
    type: 'INVOICE',
    number: 'DM/2026-27/00042',
    issuedAt: '2026-11-12T06:00:00.000Z',
    originalNumber: null,
    issuer: {
      name: 'Digimart 360 Private Limited',
      gstin: '29AABCD1234E1Z5',
      pan: 'AABCD1234E',
      address: '1st Floor, 100 Feet Road, Indiranagar, Bengaluru 560038',
      state: 'Karnataka',
      stateCode: '29',
      email: 'billing@example.com',
    },
    buyer: {
      name: 'Kerala Spice Traders',
      gstin: '32ABCDE1234F1Z5',
      address: 'Mattancherry, Kochi 682002',
      state: 'Kerala',
      stateCode: '32',
      email: 'owner@kerala-spice-traders.example',
    },
    placeOfSupply: '32-Kerala',
    lines: [
      {
        description: 'Gold membership plan, 12 months (12 Nov 2026 to 12 Nov 2027)',
        sac: '998365',
        quantity: 1,
        unitPaise: 2_499_900,
        amountPaise: 2_499_900,
      },
    ],
    adjustmentPaise: 657_479,
    adjustmentLabel: 'Unused 200 days of the Silver plan',
    ...gst,
    paymentReference: 'pay_TEST123',
    ...overrides,
  };
};

describe('renderInvoicePdf', () => {
  it('renders invoices and credit notes as PDF documents', async () => {
    const invoice = await renderInvoicePdf(sample());
    expect(invoice.subarray(0, 5).toString()).toBe('%PDF-');
    expect(invoice.length).toBeGreaterThan(2000);

    const credit = await renderInvoicePdf(
      sample({
        type: 'CREDIT_NOTE',
        number: 'CN/2026-27/00001',
        originalNumber: 'DM/2026-27/00042',
        adjustmentPaise: 0,
        ...gstBreakdown(100_000, true),
      }),
    );
    expect(credit.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
