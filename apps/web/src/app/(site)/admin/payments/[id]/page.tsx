import { Badge, Card, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { Download } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AdminHeader, DetailList } from '@/components/admin/list-chrome';
import { getAdminPayment } from '@/lib/admin';
import { adminInvoicePdfHref, rupees } from '@/lib/billing-format';
import { formatDate } from '@/lib/format';
import { PAYMENT_STATUS } from '../status';
import { RefundDialog } from './refund-dialog';

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: 'Payment' };

const dateTime = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Kolkata',
      }).format(new Date(iso))
    : '—';

export default async function AdminPaymentPage({ params }: Props) {
  const payment = await getAdminPayment((await params).id);
  if (!payment) notFound();
  const badge = PAYMENT_STATUS[payment.status];

  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/payments" className="text-sm text-teal hover:text-navy">
        ← All payments
      </Link>
      <AdminHeader
        title={payment.description}
        description={
          <>
            <Link href={`/admin/sellers/${payment.company.id}`} className="underline">
              {payment.company.name}
            </Link>{' '}
            · {rupees(payment.amountPaise)} · {dateTime(payment.paidAt ?? payment.createdAt)}
          </>
        }
        actions={
          payment.refundablePaise > 0 ? (
            <RefundDialog
              paymentId={payment.id}
              refundablePaise={payment.refundablePaise}
              kind={payment.kind}
              firstRefund={payment.refunds.every((r) => r.status === 'FAILED')}
            />
          ) : null
        }
      />
      <div className="flex flex-wrap gap-2">
        <Badge variant={badge.variant}>{badge.label}</Badge>
        {payment.failureReason ? (
          <span className="text-sm text-danger-strong">{payment.failureReason}</span>
        ) : null}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card elevation="raised-sm">
          <h2 className="mb-2 text-lg font-semibold">Amounts</h2>
          <DetailList
            items={[
              ['List price', rupees(payment.listPricePaise)],
              [
                'Upgrade credit',
                payment.adjustmentPaise ? `− ${rupees(payment.adjustmentPaise)}` : null,
              ],
              ['Taxable value', rupees(payment.taxablePaise)],
              ['GST', rupees(payment.gstPaise)],
              ['Total paid', rupees(payment.amountPaise)],
              ['Refunded', payment.refundedPaise ? rupees(payment.refundedPaise) : null],
            ]}
          />
        </Card>
        <Card elevation="raised-sm">
          <h2 className="mb-2 text-lg font-semibold">Details</h2>
          <DetailList
            items={[
              [
                'Paid by',
                payment.payer ? `${payment.payer.name ?? ''} <${payment.payer.email}>` : null,
              ],
              ['Method', payment.method?.toUpperCase()],
              ['Razorpay order', <code key="o">{payment.razorpayOrderId}</code>],
              [
                'Razorpay payment',
                payment.razorpayPaymentId ? <code key="p">{payment.razorpayPaymentId}</code> : null,
              ],
              [
                'Plan term',
                payment.subscription
                  ? `${payment.subscription.planName}: ${formatDate(payment.subscription.startsAt)} to ${formatDate(payment.subscription.endsAt)} (${payment.subscription.status.toLowerCase()})`
                  : null,
              ],
            ]}
          />
        </Card>
      </div>

      {payment.invoices.length > 0 ? (
        <Table caption="Invoices and credit notes">
          <THead>
            <tr>
              <Th>Number</Th>
              <Th>Date</Th>
              <Th className="text-right">Total</Th>
              <Th>
                <span className="sr-only">Download</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {payment.invoices.map((invoice) => (
              <tr key={invoice.id}>
                <Td className="font-medium">
                  {invoice.number}
                  {invoice.type === 'CREDIT_NOTE' ? (
                    <span className="block text-xs text-muted">Credit note</span>
                  ) : null}
                </Td>
                <Td className="text-muted">{formatDate(invoice.issuedAt)}</Td>
                <Td className="text-right">{rupees(invoice.totalPaise)}</Td>
                <Td>
                  <a
                    href={adminInvoicePdfHref(invoice.id)}
                    download
                    className="inline-flex items-center gap-1 text-sm font-semibold text-brand-strong hover:underline"
                  >
                    <Download aria-hidden="true" className="size-4" />
                    PDF<span className="sr-only"> of {invoice.number}</span>
                  </a>
                </Td>
              </tr>
            ))}
          </TBody>
        </Table>
      ) : null}

      {payment.refunds.length > 0 ? (
        <Table caption="Refunds">
          <THead>
            <tr>
              <Th>Requested</Th>
              <Th>Amount</Th>
              <Th>Status</Th>
              <Th>Reason</Th>
            </tr>
          </THead>
          <TBody>
            {payment.refunds.map((refund) => (
              <tr key={refund.id}>
                <Td className="whitespace-nowrap text-muted">{dateTime(refund.createdAt)}</Td>
                <Td className="whitespace-nowrap">
                  {rupees(refund.amountPaise)}
                  {refund.revokes ? (
                    <span className="block text-xs text-muted">Full: revoked</span>
                  ) : null}
                </Td>
                <Td>
                  <Badge
                    variant={
                      refund.status === 'PROCESSED'
                        ? 'success'
                        : refund.status === 'FAILED'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {refund.status.toLowerCase()}
                  </Badge>
                  {refund.failureReason ? (
                    <span className="block text-xs text-danger-strong">{refund.failureReason}</span>
                  ) : null}
                </Td>
                <Td>{refund.reason}</Td>
              </tr>
            ))}
          </TBody>
        </Table>
      ) : null}

      {payment.events.length > 0 ? (
        <Table caption="Razorpay webhook events">
          <THead>
            <tr>
              <Th>Received</Th>
              <Th>Event</Th>
              <Th>Result</Th>
            </tr>
          </THead>
          <TBody>
            {payment.events.map((event, index) => (
              <tr key={`${event.type}-${index}`}>
                <Td className="whitespace-nowrap text-muted">{dateTime(event.createdAt)}</Td>
                <Td>
                  <code className="text-xs">{event.type}</code>
                </Td>
                <Td className={event.error ? 'text-danger-strong' : 'text-teal'}>
                  {event.error ?? (event.processedAt ? 'Processed' : 'Pending')}
                </Td>
              </tr>
            ))}
          </TBody>
        </Table>
      ) : null}
    </div>
  );
}
