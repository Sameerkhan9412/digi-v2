import { buttonClasses } from '@digimart/ui';
import { FileSpreadsheet, Mail, MapPin, Package, Phone, UserRound } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Conversation } from '@/components/messages/conversation';
import { getThread, getThreadMessages } from '@/lib/account';
import { formatDate } from '@/lib/format';
import { getSellerEnquiry } from '@/lib/seller';
import { PipelineSelect } from './pipeline-select';

export const metadata: Metadata = { title: 'Enquiry' };

type Props = { params: Promise<{ id: string }> };

/** One lead: buyer details, pipeline stage, "Send Quotation" and the conversation. */
export default async function SellerEnquiryPage({ params }: Props) {
  const { id } = await params;
  // Opening the detail marks the enquiry read.
  const enquiry = await getSellerEnquiry(id);
  if (!enquiry) notFound();
  const [thread, messages] = await Promise.all([getThread(id), getThreadMessages(id)]);

  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/seller/enquiries"
        className="text-sm font-medium text-brand-strong hover:underline"
      >
        ← Enquiries
      </Link>
      <div className="grid gap-5 xl:grid-cols-[20rem_minmax(0,1fr)]">
        <aside className="flex flex-col gap-5 self-start rounded-card bg-surface p-5 shadow-neu-raised-sm">
          <div>
            <p className="text-sm text-muted">Received {formatDate(enquiry.createdAt)}</p>
            <h1 className="mt-1 text-xl font-semibold leading-snug">{enquiry.subject}</h1>
            {enquiry.product ? (
              <Link
                href={`/product/${enquiry.product.slug}`}
                className="mt-1 inline-flex items-center gap-1.5 text-sm text-brand-strong hover:underline"
              >
                <Package aria-hidden="true" className="size-4" />
                {enquiry.product.name}
              </Link>
            ) : null}
          </div>
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 text-sm">
            <dt>
              <UserRound aria-label="Buyer" className="size-4 text-teal" />
            </dt>
            <dd className="font-medium">{enquiry.buyerName}</dd>
            <dt>
              <Mail aria-label="Email" className="size-4 text-teal" />
            </dt>
            <dd className="break-all">
              <a href={`mailto:${enquiry.buyerEmail}`} className="text-brand-strong underline">
                {enquiry.buyerEmail}
              </a>
            </dd>
            {enquiry.buyerPhone ? (
              <>
                <dt>
                  <Phone aria-label="Phone" className="size-4 text-teal" />
                </dt>
                <dd>
                  <a href={`tel:${enquiry.buyerPhone}`} className="text-brand-strong underline">
                    {enquiry.buyerPhone}
                  </a>
                </dd>
              </>
            ) : null}
            {enquiry.buyerCity ? (
              <>
                <dt>
                  <MapPin aria-label="City" className="size-4 text-teal" />
                </dt>
                <dd>{enquiry.buyerCity}</dd>
              </>
            ) : null}
          </dl>
          {enquiry.quantity ? (
            <p className="rounded-control p-3 text-sm shadow-neu-inset">
              <span className="text-muted">Quantity needed: </span>
              <span className="font-semibold">
                {enquiry.quantity} {enquiry.unit}
              </span>
            </p>
          ) : null}
          <PipelineSelect id={enquiry.id} status={enquiry.status} />
          <Link
            href={`/seller/quotations/new?enquiryId=${enquiry.id}`}
            className={buttonClasses({ variant: 'accent', fullWidth: true })}
          >
            <FileSpreadsheet aria-hidden="true" className="size-4" />
            {enquiry.quotationIds.length > 0 ? 'Send a revised quotation' : 'Send Quotation'}
          </Link>
          {enquiry.quotationIds.length > 0 ? (
            <Link
              href={`/seller/quotations?enquiryId=${enquiry.id}`}
              className="text-center text-sm font-medium text-brand-strong hover:underline"
            >
              {enquiry.quotationIds.length} quotation
              {enquiry.quotationIds.length === 1 ? '' : 's'} sent
            </Link>
          ) : null}
        </aside>
        <div className="h-[70dvh] min-h-[28rem] overflow-hidden rounded-card bg-surface shadow-neu-raised">
          {thread ? (
            <Conversation thread={thread} initial={messages.data} />
          ) : (
            <p className="p-6 text-muted">This conversation is not available.</p>
          )}
        </div>
      </div>
    </div>
  );
}
