import { Table, TBody, Td, Th, THead } from '@digimart/ui';
import Link from 'next/link';
import type { AuditEntry } from '@/lib/admin';
import { formatDate, timeAgo } from '@/lib/format';

/** Where an audit entry's record is managed in the panel (null when there is no page). */
export function entityHref(entry: Pick<AuditEntry, 'entityType' | 'entityId'>): string | null {
  switch (entry.entityType) {
    case 'company':
      return `/admin/sellers/${entry.entityId}`;
    case 'product':
      return `/admin/products/${entry.entityId}`;
    case 'page':
      return `/admin/pages/${entry.entityId}`;
    case 'user':
      return `/admin/activity?entityType=user&entityId=${entry.entityId}`;
    case 'category':
      return '/admin/categories';
    case 'requirement':
      return '/admin/buy-leads';
    case 'review':
      return '/admin/reviews';
    case 'faq':
      return '/admin/faqs';
    case 'banner':
    case 'brand':
    case 'testimonial':
    case 'stat':
      return `/admin/homepage?tab=${entry.entityType}s`;
    default:
      return null;
  }
}

/** Flat audit-log table: when, who, what, why. */
export function ActivityTable({ entries, caption }: { entries: AuditEntry[]; caption: string }) {
  return (
    <Table caption={caption}>
      <THead>
        <tr>
          <Th>When</Th>
          <Th>Admin</Th>
          <Th>Change</Th>
          <Th>Reason</Th>
        </tr>
      </THead>
      <TBody>
        {entries.map((entry) => {
          const href = entityHref(entry);
          return (
            <tr key={entry.id}>
              <Td className="whitespace-nowrap text-muted">
                <time dateTime={entry.createdAt} title={formatDate(entry.createdAt)}>
                  {timeAgo(entry.createdAt)}
                </time>
              </Td>
              <Td className="whitespace-nowrap">
                {entry.actor ? (entry.actor.name ?? entry.actor.email) : 'Command line'}
              </Td>
              <Td>
                {href ? (
                  <Link href={href} className="hover:text-brand-strong hover:underline">
                    {entry.summary}
                  </Link>
                ) : (
                  entry.summary
                )}
              </Td>
              <Td className="max-w-80 text-teal">{entry.reason ?? ''}</Td>
            </tr>
          );
        })}
      </TBody>
    </Table>
  );
}
