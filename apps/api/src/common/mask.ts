/**
 * Contact masking for public responses (brief: masked until the buyer contacts the supplier).
 * The unmasked values are only released by the Phase 1c "Contact Supplier" flow, which logs
 * the reveal as a lead.
 */
export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 6) return 'XXXXXXXXXX';
  const local = digits.slice(-10);
  const prefix = digits.length > 10 ? `+${digits.slice(0, digits.length - 10)} ` : '';
  // +91 98XXX XXX10
  return `${prefix}${local.slice(0, 2)}XXX XXX${local.slice(-2)}`;
}

export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const [local, domain] = email.split('@');
  if (!local || !domain) return null;
  return `${local[0]}${'*'.repeat(Math.max(3, local.length - 1))}@${domain}`;
}

/** "Priya Sharma" → "Priya S."; reviewers are never fully named. */
export function shortName(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Verified buyer';
  const first = parts[0] ?? '';
  const last = parts.length > 1 ? ` ${(parts[parts.length - 1] ?? '')[0]?.toUpperCase()}.` : '';
  return `${first}${last}`;
}
