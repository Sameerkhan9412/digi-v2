import { BUSINESS_TYPE_LABELS } from '@digimart/shared';
import {
  Badge,
  buttonClasses,
  CompanyCard as CompanyTile,
  ProductCard as ProductTile,
} from '@digimart/ui';
import { CalendarClock, MapPin, Package } from 'lucide-react';
import Link from 'next/link';
import type { BuyLeadCard, CompanyCard, ProductCard } from '@/lib/catalog';
import { getConvertedPrice } from '@/lib/currency';
import {
  budgetText,
  enquireHref,
  locationText,
  moqText,
  priceText,
  timeAgo,
  yearsSince,
} from '@/lib/format';

export async function ProductTileFor({
  product,
  priority = false,
}: {
  product: ProductCard;
  priority?: boolean;
}) {
  // In another display currency the tile shows the indicative conversion (ADR-0023).
  const converted = (await getConvertedPrice()).of(product);
  return (
    <ProductTile
      linkComponent={Link}
      href={`/product/${product.slug}`}
      name={product.name}
      imageUrl={product.image?.card}
      imageAlt={product.image?.alt ?? product.name}
      price={converted ? `≈ ${converted}` : priceText(product)}
      moq={moqText(product)}
      companyName={product.company.name}
      location={locationText(product.company)}
      verified={product.company.isVerified}
      premium={product.company.isPremium}
      plan={product.company.plan}
      exporter={product.company.isExporter}
      rating={product.rating}
      ctaHref={enquireHref(product)}
      priority={priority}
    />
  );
}

/** Responsive product grid: 2 columns at 360px, 3 at 768px, 4 at 1280px. */
export function ProductGrid({
  products,
  priorityCount = 0,
  columns = 4,
}: {
  products: ProductCard[];
  priorityCount?: number;
  columns?: 3 | 4;
}) {
  return (
    <ul
      className={`grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 ${columns === 4 ? 'xl:grid-cols-4' : ''}`}
    >
      {products.map((product, index) => (
        <li key={product.id}>
          <ProductTileFor product={product} priority={index < priorityCount} />
        </li>
      ))}
    </ul>
  );
}

export function CompanyTileFor({ company }: { company: CompanyCard }) {
  return (
    <CompanyTile
      linkComponent={Link}
      href={`/company/${company.slug}`}
      name={company.name}
      logoUrl={company.logo?.thumb}
      location={locationText(company)}
      businessType={BUSINESS_TYPE_LABELS[company.businessType] ?? company.businessType}
      yearsInBusiness={yearsSince(company.yearEstablished)}
      productCount={company.productCount}
      summary={company.summary}
      verified={company.isVerified}
      gst={company.gstVerified}
      exporter={company.isExporter}
      premium={company.isPremium}
      plan={company.plan}
    />
  );
}

export function CompanyGrid({ companies }: { companies: CompanyCard[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {companies.map((company) => (
        <li key={company.id}>
          <CompanyTileFor company={company} />
        </li>
      ))}
    </ul>
  );
}

/** Buy leads never show contact details; "Send Quote" goes to the seller lead inbox (Phase 1c). */
export function BuyLeadItem({ lead }: { lead: BuyLeadCard }) {
  const budget = budgetText(lead.budget);
  return (
    <article className="flex h-full flex-col gap-3 rounded-card bg-surface p-5 shadow-neu-raised-sm">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold leading-snug text-navy">
          <Link href={`/buy-leads/${lead.id}`} className="hover:text-brand-strong">
            {lead.title}
          </Link>
        </h3>
        {lead.category ? <Badge className="shrink-0">{lead.category.name}</Badge> : null}
      </div>
      {lead.summary ? <p className="line-clamp-2 text-sm text-muted">{lead.summary}</p> : null}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {lead.quantity ? (
          <>
            <dt className="text-muted">Quantity</dt>
            <dd className="font-medium text-navy">
              {lead.quantity} {lead.unit}
            </dd>
          </>
        ) : null}
        {budget ? (
          <>
            <dt className="text-muted">Budget</dt>
            <dd className="font-medium text-navy">{budget}</dd>
          </>
        ) : null}
      </dl>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-1 text-sm text-teal">
        <span className="flex items-center gap-1.5">
          <MapPin aria-hidden="true" className="size-3.5" />
          {locationText(lead)}
        </span>
        <span className="flex items-center gap-1.5">
          <CalendarClock aria-hidden="true" className="size-3.5" />
          <time dateTime={lead.createdAt}>{timeAgo(lead.createdAt)}</time>
        </span>
      </div>
      <Link
        href={`/buy-leads/${lead.id}`}
        className={buttonClasses({ variant: 'primary', size: 'sm', fullWidth: true })}
      >
        View &amp; respond
      </Link>
    </article>
  );
}

export function BuyLeadGrid({ leads }: { leads: BuyLeadCard[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {leads.map((lead) => (
        <li key={lead.id}>
          <BuyLeadItem lead={lead} />
        </li>
      ))}
    </ul>
  );
}

export function NoImage() {
  return <Package aria-hidden="true" className="size-10 text-muted" />;
}
