import type { BadgeVariant } from '@digimart/ui';

/** Admin wording for payment statuses (plain module: server and client components). */
export const PAYMENT_STATUS: Record<
  'CREATED' | 'PAID' | 'FAILED' | 'PARTIALLY_REFUNDED' | 'REFUNDED',
  { label: string; variant: BadgeVariant }
> = {
  PAID: { label: 'Paid', variant: 'success' },
  CREATED: { label: 'Not completed', variant: 'neutral' },
  FAILED: { label: 'Failed', variant: 'danger' },
  PARTIALLY_REFUNDED: { label: 'Partly refunded', variant: 'warning' },
  REFUNDED: { label: 'Refunded', variant: 'neutral' },
};
