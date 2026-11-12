import { Building2, MapPin, Package } from 'lucide-react';
import type { ElementType, ReactNode } from 'react';
import { cn } from '../cn';
import { buttonClasses } from './button';
import { Badge, PlanBadge, type PlanBadgeValue, Rating } from './display';

interface LinkProps {
  /** Link component, e.g. Next.js `Link`. Defaults to <a>. */
  linkComponent?: ElementType;
}

export interface ProductCardProps extends LinkProps {
  href: string;
  name: string;
  /** Card-size image (480px); square crop. */
  imageUrl?: string | null;
  imageAlt?: string | null;
  /** Formatted price, e.g. "₹500 – ₹1,200 / Kg". Null shows "Ask for price". */
  price: string | null;
  moq?: string | null;
  companyName: string;
  location: string;
  verified?: boolean;
  premium?: boolean;
  /** The seller's paid plan (Silver, Gold, Platinum): shown instead of the Premium badge. */
  plan?: PlanBadgeValue | null;
  exporter?: boolean;
  rating?: { average: number; count: number };
  ctaHref: string;
  ctaLabel?: string;
  /** Eager-load the image (above the fold). */
  priority?: boolean;
  className?: string;
}

/**
 * Product tile: the whole card is one link target (the name), with a separate CTA.
 * Images use fixed dimensions to avoid layout shift and lazy-load below the fold.
 */
export function ProductCard({
  href,
  name,
  imageUrl,
  imageAlt,
  price,
  moq,
  companyName,
  location,
  verified,
  premium,
  plan,
  exporter,
  rating,
  ctaHref,
  ctaLabel = 'Get Best Price',
  priority = false,
  linkComponent: Link = 'a',
  className,
}: ProductCardProps) {
  return (
    <article
      className={cn(
        'group relative flex h-full flex-col overflow-hidden rounded-card bg-surface shadow-neu-raised-sm',
        'transition-[box-shadow,transform] duration-200 ease-neu hover:-translate-y-0.5 hover:shadow-neu-raised',
        className,
      )}
    >
      <div className="relative aspect-square overflow-hidden bg-white">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={imageAlt ?? ''}
            width={480}
            height={480}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-muted">
            <Package aria-hidden="true" className="size-10" />
          </div>
        )}
        {plan ? (
          <PlanBadge plan={plan} className="absolute left-2 top-2" />
        ) : premium ? (
          <Badge variant="premium" className="absolute left-2 top-2" />
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-navy">
          <Link
            href={href}
            className="after:absolute after:inset-0 after:content-[''] hover:text-brand-strong"
          >
            {name}
          </Link>
        </h3>
        <p className={cn('text-base font-semibold', price ? 'text-navy' : 'text-teal')}>
          {price ?? 'Ask for price'}
        </p>
        {moq ? <p className="text-xs text-muted">MOQ: {moq}</p> : null}
        {rating && rating.count > 0 ? (
          <Rating value={rating.average} count={rating.count} size="sm" />
        ) : null}
        <div className="mt-auto flex flex-col gap-1 pt-2 text-sm">
          <span className="flex items-center gap-1.5 text-teal">
            <Building2 aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">{companyName}</span>
          </span>
          <span className="flex items-center gap-1.5 text-muted">
            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">{location}</span>
          </span>
          {verified || exporter ? (
            <span className="flex flex-wrap gap-1.5 pt-1">
              {verified ? <Badge variant="verified" /> : null}
              {exporter ? <Badge variant="exporter" /> : null}
            </span>
          ) : null}
        </div>
        <Link
          href={ctaHref}
          className={buttonClasses({
            variant: 'accent',
            size: 'sm',
            fullWidth: true,
            className: 'relative z-10 mt-3',
          })}
        >
          {ctaLabel}
        </Link>
      </div>
    </article>
  );
}

export interface CompanyCardProps extends LinkProps {
  href: string;
  name: string;
  logoUrl?: string | null;
  location: string;
  businessType: string;
  yearsInBusiness?: number | null;
  productCount?: number;
  summary?: string | null;
  verified?: boolean;
  gst?: boolean;
  exporter?: boolean;
  premium?: boolean;
  /** The seller's paid plan (Silver, Gold, Platinum): shown instead of the Premium badge. */
  plan?: PlanBadgeValue | null;
  footer?: ReactNode;
  className?: string;
}

export function CompanyCard({
  href,
  name,
  logoUrl,
  location,
  businessType,
  yearsInBusiness,
  productCount,
  summary,
  verified,
  gst,
  exporter,
  premium,
  plan,
  footer,
  linkComponent: Link = 'a',
  className,
}: CompanyCardProps) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  return (
    <article
      className={cn(
        'relative flex h-full flex-col gap-3 rounded-card bg-surface p-5 shadow-neu-raised-sm',
        'transition-[box-shadow,transform] duration-200 ease-neu hover:-translate-y-0.5 hover:shadow-neu-raised',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-control bg-white font-heading text-lg font-semibold text-teal shadow-neu-inset">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt=""
              width={56}
              height={56}
              loading="lazy"
              className="size-full object-contain p-1"
            />
          ) : (
            <span aria-hidden="true">{initials}</span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 font-semibold leading-snug text-navy">
            <Link
              href={href}
              className="after:absolute after:inset-0 after:content-[''] hover:text-brand-strong"
            >
              {name}
            </Link>
          </h3>
          <p className="mt-0.5 flex items-center gap-1 text-sm text-muted">
            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
            {location}
          </p>
        </div>
      </div>
      <p className="text-sm text-teal">
        {businessType}
        {yearsInBusiness ? ` · ${yearsInBusiness} yrs in business` : ''}
        {productCount !== undefined ? ` · ${productCount} products` : ''}
      </p>
      {summary ? <p className="line-clamp-2 text-sm text-muted">{summary}</p> : null}
      <div className="mt-auto flex flex-wrap gap-1.5">
        {verified ? <Badge variant="verified" /> : null}
        {gst ? <Badge variant="gst" /> : null}
        {exporter ? <Badge variant="exporter" /> : null}
        {plan ? <PlanBadge plan={plan} /> : premium ? <Badge variant="premium" /> : null}
      </div>
      {footer ? <div className="relative z-10">{footer}</div> : null}
    </article>
  );
}
