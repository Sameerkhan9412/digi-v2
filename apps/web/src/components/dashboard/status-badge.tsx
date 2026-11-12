import { Badge, type BadgeVariant } from '@digimart/ui';

type Status = { label: string; variant: BadgeVariant };

const STATUSES: Record<string, Record<string, Status>> = {
  requirement: {
    PENDING: { label: 'In review', variant: 'warning' },
    OPEN: { label: 'Open', variant: 'success' },
    CLOSED: { label: 'Closed', variant: 'neutral' },
    SPAM: { label: 'Removed', variant: 'danger' },
  },
  quotation: {
    SENT: { label: 'Awaiting your decision', variant: 'warning' },
    ACCEPTED: { label: 'Accepted', variant: 'success' },
    REJECTED: { label: 'Declined', variant: 'neutral' },
  },
  enquiry: {
    NEW: { label: 'Sent', variant: 'neutral' },
    CONTACTED: { label: 'Supplier replied', variant: 'warning' },
    QUOTED: { label: 'Quote received', variant: 'warning' },
    WON: { label: 'Deal done', variant: 'success' },
    LOST: { label: 'Closed', variant: 'neutral' },
  },
  /** Seller view of the same enquiry statuses: the lead pipeline. */
  pipeline: {
    NEW: { label: 'New', variant: 'warning' },
    CONTACTED: { label: 'Contacted', variant: 'neutral' },
    QUOTED: { label: 'Quoted', variant: 'neutral' },
    WON: { label: 'Won', variant: 'success' },
    LOST: { label: 'Lost', variant: 'danger' },
  },
  product: {
    DRAFT: { label: 'Draft', variant: 'neutral' },
    PENDING: { label: 'In review', variant: 'warning' },
    ACTIVE: { label: 'Live', variant: 'success' },
    REJECTED: { label: 'Rejected', variant: 'danger' },
  },
  /** Admin wording for buy-lead moderation. */
  lead: {
    PENDING: { label: 'Awaiting approval', variant: 'warning' },
    OPEN: { label: 'Open', variant: 'success' },
    CLOSED: { label: 'Closed', variant: 'neutral' },
    SPAM: { label: 'Spam', variant: 'danger' },
  },
  company: {
    PENDING: { label: 'Under review', variant: 'warning' },
    APPROVED: { label: 'Approved', variant: 'success' },
    REJECTED: { label: 'Rejected', variant: 'danger' },
    SUSPENDED: { label: 'Suspended', variant: 'danger' },
  },
};

/** Status chip with buyer-facing wording (colour plus text, never colour alone). */
export function StatusBadge({
  kind,
  status,
}: {
  kind: 'requirement' | 'quotation' | 'enquiry' | 'pipeline' | 'product' | 'company' | 'lead';
  status: string;
}) {
  const entry = STATUSES[kind]?.[status] ?? { label: status, variant: 'neutral' as const };
  return <Badge variant={entry.variant}>{entry.label}</Badge>;
}
