import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { QuotationBuilder } from '@/components/seller/quotation-builder';
import { getBuyLead } from '@/lib/account';
import { getSellerEnquiry, getSellerProducts } from '@/lib/seller';

export const metadata: Metadata = { title: 'New quotation' };

type Props = { searchParams: Promise<{ enquiryId?: string; requirementId?: string }> };

/** Quotation builder for an enquiry (`?enquiryId=`) or a buy lead (`?requirementId=`). */
export default async function NewQuotationPage({ searchParams }: Props) {
  const { enquiryId, requirementId } = await searchParams;
  const [enquiry, lead, catalogue] = await Promise.all([
    enquiryId ? getSellerEnquiry(enquiryId) : null,
    !enquiryId && requirementId ? getBuyLead(requirementId) : null,
    getSellerProducts({ status: 'ACTIVE', limit: 50, sort: 'name' }),
  ]);
  if (!enquiry && !lead) notFound();

  const products = catalogue.data.map((p) => ({
    id: p.id,
    name: p.name,
    unit: p.priceUnit,
    price: p.priceMin,
  }));
  const product = enquiry?.product ? products.find((p) => p.id === enquiry.product?.id) : undefined;
  const quantity = (enquiry?.quantity ?? lead?.quantity ?? '').replace(/[^\d.]/g, '');
  const unit = enquiry?.unit ?? lead?.unit ?? product?.unit ?? undefined;

  return (
    <div className="flex flex-col gap-5">
      <Link
        href={enquiry ? `/seller/enquiries/${enquiry.id}` : `/buy-leads/${lead?.id ?? ''}`}
        className="text-sm font-medium text-brand-strong hover:underline"
      >
        ← Back
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">New quotation</h1>
        <p className="mt-1 text-teal">
          {enquiry
            ? `For ${enquiry.buyerName}: ${enquiry.subject}`
            : `For buy lead: ${lead?.title ?? ''}${lead?.city ? ` (${lead.city})` : ''}`}
          {(enquiry?.quantity ?? lead?.quantity)
            ? ` · needs ${enquiry?.quantity ?? lead?.quantity} ${enquiry?.unit ?? lead?.unit ?? ''}`
            : ''}
        </p>
      </div>
      <QuotationBuilder
        target={enquiry ? { enquiryId: enquiry.id } : { requirementId: lead?.id ?? '' }}
        products={products}
        initialLine={{
          productId: product?.id,
          name: product?.name ?? enquiry?.subject ?? lead?.title ?? '',
          quantity: quantity || undefined,
          unit,
          unitPrice: product?.price != null ? String(product.price) : undefined,
        }}
      />
    </div>
  );
}
