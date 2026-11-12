import { Badge, EmptyState, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { Building2 } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminHeader, FilterTabs, ListSearch } from '@/components/admin/list-chrome';
import { PageLinks } from '@/components/catalog/page-links';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { getAdminCompanies } from '@/lib/admin';
import { businessTypeLabel, formatDate } from '@/lib/format';
import { enumParam, hrefWith, pageParam, type SearchParams, textParam } from '@/lib/list-params';

export const metadata: Metadata = { title: 'Sellers' };

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'] as const;
const TABS = [
  { status: 'PENDING', label: 'Awaiting approval' },
  { status: 'APPROVED', label: 'Approved' },
  { status: 'REJECTED', label: 'Rejected' },
  { status: 'SUSPENDED', label: 'Suspended' },
  { status: undefined, label: 'All' },
] as const;

export default async function AdminSellersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const status = enumParam(params, 'status', STATUSES);
  const q = textParam(params, 'q');
  const page = pageParam(params);
  // The approval queue is first come, first served.
  const sort = status === 'PENDING' ? 'oldest' : 'newest';
  const [{ data, meta }, pending] = await Promise.all([
    getAdminCompanies({ status, q, page, sort, limit: 20 }),
    getAdminCompanies({ status: 'PENDING', limit: 1 }),
  ]);
  const href = (next: { status?: string; page?: number }) =>
    hrefWith('/admin/sellers', { status: next.status, q, page: next.page });

  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title="Sellers"
        description={`${new Intl.NumberFormat('en-IN').format(meta.total)} in this view`}
      />
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <FilterTabs
          label="Filter sellers by status"
          tabs={TABS.map((tab) => ({
            label: tab.label,
            href: href({ status: tab.status }),
            active: tab.status === status,
            count: tab.status === 'PENDING' ? pending.meta.total : undefined,
          }))}
        />
        <ListSearch
          label="Search sellers"
          placeholder="Name, city, GSTIN or owner email"
          value={q}
          keep={{ status }}
        />
      </div>

      {data.length === 0 ? (
        <EmptyState
          icon={<Building2 />}
          title={status === 'PENDING' && !q ? 'No sellers waiting' : 'No sellers match'}
          description={
            status === 'PENDING' && !q
              ? 'New seller sign-ups appear here for approval.'
              : 'Try another search or status.'
          }
        />
      ) : (
        <Table caption="Sellers">
          <THead>
            <tr>
              <Th>Company</Th>
              <Th>Owner</Th>
              <Th>Location</Th>
              <Th>Status</Th>
              <Th>Badges</Th>
              <Th className="text-right">Products</Th>
              <Th>Joined</Th>
            </tr>
          </THead>
          <TBody>
            {data.map((company) => (
              <tr key={company.id}>
                <Td>
                  <Link
                    href={`/admin/sellers/${company.id}`}
                    className="font-medium hover:text-brand-strong"
                  >
                    {company.name}
                  </Link>
                  <span className="block text-xs text-muted">
                    {businessTypeLabel(company.businessType)}
                    {company.gstNumber ? ` · GSTIN ${company.gstNumber}` : ''}
                  </span>
                </Td>
                <Td>
                  <span className="block">{company.owner.name ?? '—'}</span>
                  <span className="block text-xs text-muted">{company.owner.email}</span>
                  {company.owner.isBlocked ? <Badge variant="danger">Blocked</Badge> : null}
                </Td>
                <Td className="whitespace-nowrap">
                  {company.city}, {company.state}
                </Td>
                <Td>
                  <StatusBadge kind="company" status={company.status} />
                </Td>
                <Td>
                  <span className="flex flex-wrap gap-1">
                    {company.isVerified ? <Badge variant="verified" /> : null}
                    {company.gstVerified ? <Badge variant="gst" /> : null}
                    {company.isPremium ? <Badge variant="premium" /> : null}
                  </span>
                </Td>
                <Td className="text-right">{company.productCount}</Td>
                <Td className="whitespace-nowrap text-muted">{formatDate(company.createdAt)}</Td>
              </tr>
            ))}
          </TBody>
        </Table>
      )}
      <PageLinks
        page={meta.page}
        pageCount={meta.pageCount}
        hrefFor={(p) => href({ status, page: p })}
      />
    </div>
  );
}
