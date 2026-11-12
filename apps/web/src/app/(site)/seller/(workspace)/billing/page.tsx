import { Badge, buttonClasses, Card, EmptyState, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { Coins, Download, FileText, ReceiptIndianRupee } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { FilterTabs } from '@/components/admin/list-chrome';
import { PageLinks } from '@/components/catalog/page-links';
import { getBillingSummary, getCreditHistory, getInvoices, getPayments } from '@/lib/billing';
import { CREDIT_REASON_LABEL, invoicePdfHref, rupees } from '@/lib/billing-format';
import { formatDate } from '@/lib/format';
import { enumParam, hrefWith, pageParam, type SearchParams } from '@/lib/list-params';

export const metadata: Metadata = { title: 'Plan & billing' };

const TABS = [
  ['invoices', 'Invoices'],
  ['payments', 'Payments'],
  ['credits', 'Credit history'],
] as const;
type Tab = (typeof TABS)[number][0];

const n = (value: number) => new Intl.NumberFormat('en-IN').format(value);

const PAYMENT_STATUS: Record<
  string,
  { label: string; variant: 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  CREATED: { label: 'Not completed', variant: 'neutral' },
  PAID: { label: 'Paid', variant: 'success' },
  FAILED: { label: 'Failed', variant: 'danger' },
  PARTIALLY_REFUNDED: { label: 'Partly refunded', variant: 'warning' },
  REFUNDED: { label: 'Refunded', variant: 'neutral' },
};

function Usage({ label, used, limit }: { label: string; used: number; limit: number }) {
  const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
  const full = used >= limit;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between text-sm">
        <span>{label}</span>
        <span className={full ? 'font-semibold text-danger-strong' : 'text-teal'}>
          {n(used)} of {n(limit)}
        </span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
        className="h-2.5 overflow-hidden rounded-full shadow-neu-inset"
      >
        <div
          className={
            full
              ? 'h-full bg-danger-strong'
              : percent > 80
                ? 'h-full bg-warning'
                : 'h-full bg-brand-strong'
          }
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

export default async function SellerBillingPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const tab: Tab =
    enumParam(
      params,
      'tab',
      TABS.map(([key]) => key),
    ) ?? 'invoices';
  const page = pageParam(params);
  const summary = await getBillingSummary();
  if (!summary) return null;
  const { plan, subscription, renewal, usage, credits } = summary;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Plan &amp; billing</h1>
          <p className="mt-1 text-teal">Your membership, lead credits and GST invoices.</p>
        </div>
        <Link href="/pricing" className={buttonClasses({ variant: 'accent' })}>
          {plan.isFree ? 'Upgrade plan' : 'Renew or upgrade'}
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card elevation="raised-sm" className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-muted">Current plan</p>
              <p className="font-heading text-2xl font-semibold">{plan.name}</p>
            </div>
            {plan.premiumBadge ? <Badge variant="premium" /> : null}
          </div>
          {subscription ? (
            <p
              className={
                subscription.daysLeft <= 15
                  ? 'text-sm font-semibold text-danger-strong'
                  : 'text-sm text-teal'
              }
            >
              Active until {formatDate(subscription.endsAt)} ({subscription.daysLeft}{' '}
              {subscription.daysLeft === 1 ? 'day' : 'days'} left)
              {renewal
                ? `. Renewed: ${renewal.planName} runs from ${formatDate(renewal.startsAt)} to ${formatDate(renewal.endsAt)}.`
                : subscription.daysLeft <= 15
                  ? '. Renew now to keep your limits; nothing is lost by renewing early.'
                  : '.'}
            </p>
          ) : (
            <p className="text-sm text-teal">
              The free plan. Upgrade for more products, yearly lead credits, a Premium badge and
              homepage features.
            </p>
          )}
          <Usage label="Products" used={usage.products.used} limit={usage.products.limit} />
          <Usage
            label="Featured on the homepage"
            used={usage.featured.used}
            limit={usage.featured.limit}
          />
          {usage.products.used >= usage.products.limit ? (
            <p className="text-sm text-danger-strong">
              You have reached your product limit.{' '}
              <Link href="/pricing" className="font-semibold underline">
                Upgrade to add more
              </Link>
              .
            </p>
          ) : null}
        </Card>

        <Card elevation="raised-sm" className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <span className="flex size-12 items-center justify-center rounded-full text-accent-strong shadow-neu-inset">
              <Coins aria-hidden="true" className="size-6" />
            </span>
            <div>
              <p className="text-sm text-muted">Lead credits</p>
              <p className="font-heading text-2xl font-semibold">{n(credits.balance)}</p>
            </div>
          </div>
          <p className="text-sm text-teal">
            One credit unlocks a buyer’s contact details on a buy lead. Plan credits expire with the
            plan; pack credits never expire and are used last.
          </p>
          {credits.next ? (
            <p className="text-sm text-teal">
              Next plan credits: <strong>+{n(credits.next.amount)}</strong> on{' '}
              {formatDate(credits.next.at)}. Plan credits arrive every month.
            </p>
          ) : null}
          {credits.expiringSoon ? (
            <p className="text-sm font-semibold text-accent-strong">
              {n(credits.expiringSoon.amount)} credits expire on{' '}
              {formatDate(credits.expiringSoon.expiresAt)}.
            </p>
          ) : null}
          <div className="mt-auto flex flex-wrap gap-2">
            <Link href="/pricing#credits" className={buttonClasses({ variant: 'primary' })}>
              Buy credits
            </Link>
            <Link href="/seller/leads" className={buttonClasses()}>
              Browse buy leads
            </Link>
          </div>
        </Card>
      </div>

      <FilterTabs
        label="Billing history"
        tabs={TABS.map(([key, label]) => ({
          label,
          href: hrefWith('/seller/billing', { tab: key === 'invoices' ? undefined : key }),
          active: key === tab,
        }))}
      />
      {tab === 'invoices' ? <InvoicesTab page={page} /> : null}
      {tab === 'payments' ? <PaymentsTab page={page} /> : null}
      {tab === 'credits' ? <CreditsTab page={page} /> : null}
    </div>
  );
}

async function InvoicesTab({ page }: { page: number }) {
  const { data, meta } = await getInvoices(page);
  if (data.length === 0) {
    return (
      <EmptyState
        icon={<FileText />}
        title="No invoices yet"
        description="GST invoices appear here after you buy a plan or a credit pack."
      />
    );
  }
  return (
    <>
      <Table caption="Invoices and credit notes">
        <THead>
          <tr>
            <Th>Number</Th>
            <Th>Date</Th>
            <Th>Description</Th>
            <Th className="text-right">Taxable</Th>
            <Th className="text-right">GST</Th>
            <Th className="text-right">Total</Th>
            <Th>
              <span className="sr-only">Download</span>
            </Th>
          </tr>
        </THead>
        <TBody>
          {data.map((invoice) => (
            <tr key={invoice.id}>
              <Td className="whitespace-nowrap font-medium">
                {invoice.number}
                {invoice.type === 'CREDIT_NOTE' ? (
                  <span className="block text-xs text-muted">
                    Credit note for {invoice.originalNumber}
                  </span>
                ) : null}
              </Td>
              <Td className="whitespace-nowrap text-muted">{formatDate(invoice.issuedAt)}</Td>
              <Td className="min-w-56">{invoice.description}</Td>
              <Td className="whitespace-nowrap text-right">{rupees(invoice.taxablePaise)}</Td>
              <Td className="whitespace-nowrap text-right">{rupees(invoice.gstPaise)}</Td>
              <Td className="whitespace-nowrap text-right font-semibold">
                {invoice.type === 'CREDIT_NOTE' ? '− ' : ''}
                {rupees(invoice.totalPaise)}
              </Td>
              <Td>
                <a
                  href={invoicePdfHref(invoice.id)}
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
      <PageLinks
        page={meta.page}
        pageCount={meta.pageCount}
        hrefFor={(p) => hrefWith('/seller/billing', { page: p })}
      />
    </>
  );
}

async function PaymentsTab({ page }: { page: number }) {
  const { data, meta } = await getPayments(page);
  if (data.length === 0) {
    return (
      <EmptyState
        icon={<ReceiptIndianRupee />}
        title="No payments yet"
        description="Plans and credit packs you buy are listed here."
      />
    );
  }
  return (
    <>
      <Table caption="Payments">
        <THead>
          <tr>
            <Th>Date</Th>
            <Th>For</Th>
            <Th>Status</Th>
            <Th>Method</Th>
            <Th className="text-right">Amount</Th>
          </tr>
        </THead>
        <TBody>
          {data.map((payment) => {
            const status = PAYMENT_STATUS[payment.status] ?? PAYMENT_STATUS.CREATED!;
            return (
              <tr key={payment.id}>
                <Td className="whitespace-nowrap text-muted">
                  {formatDate(payment.paidAt ?? payment.createdAt)}
                </Td>
                <Td className="min-w-56">{payment.description}</Td>
                <Td>
                  <Badge variant={status.variant}>{status.label}</Badge>
                  {payment.refundedPaise > 0 ? (
                    <span className="block text-xs text-muted">
                      {rupees(payment.refundedPaise)} refunded
                    </span>
                  ) : null}
                </Td>
                <Td className="uppercase text-muted">{payment.method ?? '—'}</Td>
                <Td className="whitespace-nowrap text-right font-semibold">
                  {rupees(payment.amountPaise)}
                </Td>
              </tr>
            );
          })}
        </TBody>
      </Table>
      <PageLinks
        page={meta.page}
        pageCount={meta.pageCount}
        hrefFor={(p) => hrefWith('/seller/billing', { tab: 'payments', page: p })}
      />
    </>
  );
}

async function CreditsTab({ page }: { page: number }) {
  const { data, meta } = await getCreditHistory(page);
  if (data.length === 0) {
    return (
      <EmptyState
        icon={<Coins />}
        title="No credit activity yet"
        description="Credits you receive and spend on buy leads are listed here."
      />
    );
  }
  return (
    <>
      <Table caption="Lead credit history">
        <THead>
          <tr>
            <Th>Date</Th>
            <Th>What</Th>
            <Th className="text-right">Credits</Th>
            <Th>Expires</Th>
          </tr>
        </THead>
        <TBody>
          {data.map((row) => (
            <tr key={row.id}>
              <Td className="whitespace-nowrap text-muted">{formatDate(row.createdAt)}</Td>
              <Td>
                {CREDIT_REASON_LABEL[row.reason]}
                {row.requirement ? (
                  <Link
                    href={`/buy-leads/${row.requirement.id}`}
                    className="block text-xs text-brand-strong hover:underline"
                  >
                    {row.requirement.title}
                  </Link>
                ) : row.note ? (
                  <span className="block text-xs text-muted">{row.note}</span>
                ) : null}
              </Td>
              <Td
                className={
                  row.amount > 0
                    ? 'text-right font-semibold text-brand-strong'
                    : 'text-right text-danger-strong'
                }
              >
                {row.amount > 0 ? `+${n(row.amount)}` : `−${n(-row.amount)}`}
              </Td>
              <Td className="whitespace-nowrap text-muted">
                {row.amount > 0 ? (row.expiresAt ? formatDate(row.expiresAt) : 'Never') : ''}
              </Td>
            </tr>
          ))}
        </TBody>
      </Table>
      <PageLinks
        page={meta.page}
        pageCount={meta.pageCount}
        hrefFor={(p) => hrefWith('/seller/billing', { tab: 'credits', page: p })}
      />
    </>
  );
}
