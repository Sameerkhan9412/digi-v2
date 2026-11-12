import { formatINR, type NotificationJob } from '@digimart/shared';

/** A matched buy lead as shown in emails. */
export interface MatchedLead {
  id: string;
  title: string;
  city: string | null;
  quantity: string | null;
  unit: string | null;
  budget: number | null;
}

const MAX_LEADS_PER_EMAIL = 10;

/** "500 Kg · Mumbai · ₹1,25,000" */
export function leadSummary(lead: MatchedLead): string {
  return (
    [
      lead.quantity ? `${lead.quantity} ${lead.unit ?? ''}`.trim() : null,
      lead.city,
      lead.budget !== null ? formatINR(lead.budget) : null,
    ]
      .filter(Boolean)
      .join(' · ') || 'Details in your dashboard'
  );
}

/** Instant alert for one matched lead (paid plans, ADR-0016). */
export function instantNotification(ownerId: string, lead: MatchedLead): NotificationJob {
  return {
    userId: ownerId,
    type: 'BUY_LEAD_MATCH',
    title: `New buy lead: ${lead.title}`,
    body: 'A buyer just posted a requirement in your category. Sellers who quote early win more often.',
    link: `/buy-leads/${lead.id}`,
    details: [['Requirement', leadSummary(lead)]],
    ctaLabel: 'View and send quote',
  };
}

/**
 * Daily digest of a seller's matched leads (free plan, and paid sellers over the instant cap).
 * One email per seller, at most 10 leads listed.
 */
export function digestNotification(
  company: { ownerId: string; name: string },
  leads: MatchedLead[],
): NotificationJob {
  const shown = leads.slice(0, MAX_LEADS_PER_EMAIL);
  const more = leads.length - shown.length;
  return {
    userId: company.ownerId,
    type: 'BUY_LEAD_MATCH',
    title: `${leads.length} new buy ${leads.length === 1 ? 'lead' : 'leads'} for ${company.name}`,
    body:
      'Buyers posted requirements in your categories.' +
      (more > 0 ? ` Showing ${shown.length}; ${more} more in your dashboard.` : '') +
      ' Paid plans get each lead by email the moment it is posted.',
    link: '/seller/leads',
    details: shown.map((lead) => [lead.title, leadSummary(lead)]),
    ctaLabel: 'See buy leads',
  };
}
