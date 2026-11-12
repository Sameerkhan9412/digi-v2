import { formatINR } from '@digimart/shared';
import { Badge, buttonClasses, Rating, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { MessageSquare } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { getQuotation } from '@/lib/account';
import { formatDate } from '@/lib/format';
import { QuoteDecision } from '../../actions';

export const metadata: Metadata = { title: 'Quotation' };

type Props = { params: Promise<{ id: string }> };

const money = (value: number) => formatINR(value, { paise: true });

export default async function QuotationPage({ params }: Props) {
  const quote = await getQuotation((await params).id);
  if (!quote) notFound();
  const decidable = quote.status === 'SENT' && !quote.isExpired;

  return (
    <div className="flex flex-col gap-6">
      <Link href="/buyer/quotes" className="text-sm font-medium text-brand-strong hover:underline">
        ← All quotes
      </Link>
      <header className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-muted">Quotation from</p>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold">
            <Link href={`/company/${quote.company.slug}`} className="hover:text-brand-strong">
              {quote.company.name}
            </Link>
            {quote.company.isVerified ? <Badge variant="verified" /> : null}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-teal">
            {quote.company.city}
            {quote.company.rating.count > 0 ? (
              <Rating
                value={quote.company.rating.average}
                count={quote.company.rating.count}
                size="sm"
              />
            ) : null}
            <span>Received {formatDate(quote.createdAt)}</span>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <StatusBadge kind="quotation" status={quote.status} />
            {quote.isExpired ? <Badge variant="danger">Expired</Badge> : null}
          </div>
        </div>
        <div className="flex flex-col gap-3 sm:items-end">
          <p className="font-heading text-3xl font-semibold">{money(quote.total)}</p>
          <p className="-mt-2 text-xs text-muted">incl. {quote.gstPercent}% GST</p>
          {decidable ? (
            <QuoteDecision id={quote.id} supplier={quote.company.name} total={quote.total} />
          ) : null}
        </div>
      </header>

      {quote.message ? (
        <blockquote className="rounded-card p-5 text-[15px] leading-relaxed shadow-neu-inset">
          <p className="whitespace-pre-line">{quote.message}</p>
        </blockquote>
      ) : null}

      <section aria-labelledby="items">
        <h2 id="items" className="mb-3 text-lg font-semibold">
          Items
        </h2>
        <div className="overflow-x-auto">
          <Table caption="Quoted items">
            <THead>
              <tr>
                <Th>Item</Th>
                <Th className="text-right">Quantity</Th>
                <Th className="text-right">Unit price</Th>
                <Th className="text-right">Amount</Th>
              </tr>
            </THead>
            <TBody>
              {quote.items.map((item, index) => (
                <tr key={`${item.name}-${index}`}>
                  <Td>{item.name}</Td>
                  <Td className="text-right">
                    {item.quantity} {item.unit}
                  </Td>
                  <Td className="text-right">{money(item.unitPrice)}</Td>
                  <Td className="text-right">{money(item.amount)}</Td>
                </tr>
              ))}
              <tr>
                <Td colSpan={3} className="text-right text-muted">
                  Subtotal
                </Td>
                <Td className="text-right">{money(quote.subtotal)}</Td>
              </tr>
              <tr>
                <Td colSpan={3} className="text-right text-muted">
                  GST ({quote.gstPercent}%)
                </Td>
                <Td className="text-right">{money(quote.gstAmount)}</Td>
              </tr>
              <tr>
                <Td colSpan={3} className="text-right font-semibold">
                  Total
                </Td>
                <Td className="text-right font-semibold">{money(quote.total)}</Td>
              </tr>
            </TBody>
          </Table>
        </div>
      </section>

      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-control p-4 shadow-neu-inset">
          <dt className="text-xs text-muted">Delivery</dt>
          <dd className="font-semibold">
            {quote.deliveryDays !== null ? `${quote.deliveryDays} days` : 'Not stated'}
          </dd>
        </div>
        <div className="rounded-control p-4 shadow-neu-inset">
          <dt className="text-xs text-muted">Valid till</dt>
          <dd className="font-semibold">
            {quote.validTill ? formatDate(`${quote.validTill}T00:00:00+05:30`) : 'Not stated'}
          </dd>
        </div>
        <div className="rounded-control p-4 shadow-neu-inset">
          <dt className="text-xs text-muted">Payment and other terms</dt>
          <dd className="whitespace-pre-line font-semibold">{quote.terms ?? 'None stated'}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap gap-3">
        {quote.enquiryId ? (
          <Link
            href={`/messages/${quote.enquiryId}`}
            className={buttonClasses({ variant: 'primary' })}
          >
            <MessageSquare aria-hidden="true" className="size-4" />
            Message {quote.company.name}
          </Link>
        ) : null}
        {quote.requirementId ? (
          <Link
            href={`/buyer/quotes?requirementId=${quote.requirementId}`}
            className={buttonClasses()}
          >
            Other quotes for this requirement
          </Link>
        ) : null}
      </div>
    </div>
  );
}
