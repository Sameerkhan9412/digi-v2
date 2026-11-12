import { Badge, EmptyState, Select, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { CreditCard } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminHeader, FilterTabs, ListSearch } from '@/components/admin/list-chrome';
import { PageLinks } from '@/components/catalog/page-links';
import { getAdminPayments } from '@/lib/admin';
import { rupees } from '@/lib/billing-format';
import { formatDate } from '@/lib/format';
import { enumParam, hrefWith, pageParam, type SearchParams, textParam } from '@/lib/list-params';
import { PAYMENT_STATUS } from './status';

export const metadata: Metadata = { title: 'Payments' };

const STATUSES = ['PAID', 'CREATED', 'FAILED', 'PARTIALLY_REFUNDED', 'REFUNDED'] as const;
const KINDS = ['PLAN', 'CREDIT_PACK'] as const;

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const status = enumParam(params, 'status', STATUSES);
  const kind = enumParam(params, 'kind', KINDS);
  const q = textParam(params, 'q');
  const companyId = textParam(params, 'companyId', 40);
  const page = pageParam(params);
  const { data, meta } = await getAdminPayments({ status, kind, q, companyId, page, limit: 25 });
  const href = (next: { status?: string; page?: number }) =>
    hrefWith('/admin/payments', { status: next.status, kind, q, companyId, page: next.page });

  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title="Payments"
        description={`${new Intl.NumberFormat('en-IN').format(meta.total)} in this view. Amounts include GST.`}
      />
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <FilterTabs
          label="Filter payments by status"
          tabs={[
            { label: 'All', href: href({}), active: !status },
            ...STATUSES.map((value) => ({
              label: PAYMENT_STATUS[value].label,
              href: href({ status: value }),
              active: status === value,
            })),
          ]}
        />
        <ListSearch
          label="Search payments"
          placeholder="Company, order_… or pay_… id"
          value={q}
          keep={{ status, companyId }}
        >
          <Select
            label="Kind"
            hideLabel
            name="kind"
            defaultValue={kind ?? ''}
            options={[
              { value: '', label: 'Plans and packs' },
              { value: 'PLAN', label: 'Plans' },
              { value: 'CREDIT_PACK', label: 'Credit packs' },
            ]}
          />
        </ListSearch>
      </div>

      {data.length === 0 ? (
        <EmptyState
          icon={<CreditCard />}
          title="No payments match"
          description="Try another filter."
        />
      ) : (
        <Table caption="Payments">
          <THead>
            <tr>
              <Th>Date</Th>
              <Th>Seller</Th>
              <Th>For</Th>
              <Th>Status</Th>
              <Th>Razorpay</Th>
              <Th className="text-right">Amount</Th>
            </tr>
          </THead>
          <TBody>
            {data.map((payment) => {
              const badge = PAYMENT_STATUS[payment.status];
              return (
                <tr key={payment.id}>
                  <Td className="whitespace-nowrap text-muted">
                    {formatDate(payment.paidAt ?? payment.createdAt)}
                  </Td>
                  <Td>
                    <Link
                      href={`/admin/sellers/${payment.company.id}`}
                      className="hover:text-brand-strong"
                    >
                      {payment.company.name}
                    </Link>
                  </Td>
                  <Td className="min-w-48">
                    <Link
                      href={`/admin/payments/${payment.id}`}
                      className="font-medium hover:text-brand-strong"
                    >
                      {payment.description}
                    </Link>
                  </Td>
                  <Td>
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                  </Td>
                  <Td className="text-xs text-muted">
                    <code>{payment.razorpayPaymentId ?? payment.razorpayOrderId}</code>
                  </Td>
                  <Td className="whitespace-nowrap text-right font-semibold">
                    {rupees(payment.amountPaise)}
                    {payment.refundedPaise > 0 ? (
                      <span className="block text-xs font-normal text-muted">
                        −{rupees(payment.refundedPaise)} refunded
                      </span>
                    ) : null}
                  </Td>
                </tr>
              );
            })}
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
