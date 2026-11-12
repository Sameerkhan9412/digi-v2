import type { Schemas } from '@digimart/api-client';

/** Billing display helpers, safe in server and client components (ADR-0014). */

type CreditReason = Schemas['CreditTransactionList'][number]['reason'];

/** Browser download link through the BFF proxy (keeps the token server-side). */
export const invoicePdfHref = (id: string) => `/api/bff/api/v1/seller/invoices/${id}/pdf`;
export const adminInvoicePdfHref = (id: string) => `/api/bff/api/v1/admin/invoices/${id}/pdf`;

/** "₹14,158.82", or "₹11,999" when whole rupees. */
export function rupees(paise: number): string {
  const whole = paise % 100 === 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(paise / 100);
}

export const CREDIT_REASON_LABEL: Record<CreditReason, string> = {
  PLAN_GRANT: 'Plan credits',
  PACK_PURCHASE: 'Credit pack',
  ADMIN_GRANT: 'Added by Digimart 360',
  ADMIN_DEBIT: 'Removed by Digimart 360',
  UNLOCK: 'Buy lead unlocked',
  EXPIRY: 'Expired',
  REFUND_REVERSAL: 'Refund',
};
