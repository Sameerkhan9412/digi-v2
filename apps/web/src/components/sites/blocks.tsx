import { BUSINESS_TYPE_LABELS, type BusinessType } from '@digimart/shared';
import { cn } from '@digimart/ui';
import {
  Award,
  BadgeCheck,
  CalendarDays,
  FileCheck2,
  Globe2,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Star,
  User,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { moqText, priceText, yearsSince } from '@/lib/format';
import type { SiteContent } from '@/lib/sites/data';
import type { NavItem, SiteCardProduct } from './types';

/* Building blocks shared by every template (ADR-0017). */

export function siteNav(site: SiteContent): NavItem[] {
  return [
    { href: '/', label: 'Home' },
    { href: '/products', label: 'Products' },
    { href: '/about', label: 'About us' },
    ...(site.theme.gallery && site.gallery.length ? [{ href: '/gallery', label: 'Gallery' }] : []),
    { href: '/contact', label: 'Contact' },
  ];
}

export const businessType = (type: string) => BUSINESS_TYPE_LABELS[type as BusinessType] ?? type;

export function SiteLogo({ site, className }: { site: SiteContent; className?: string }) {
  return (
    <Link href="/" className={cn('flex min-w-0 items-center gap-3', className)}>
      {site.profile.logo ? (
        <Image
          src={site.profile.logo.thumb}
          alt=""
          width={44}
          height={44}
          className="size-11 shrink-0 rounded-full bg-white object-contain"
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-strong font-heading text-lg font-semibold text-white"
        >
          {site.profile.name.slice(0, 1)}
        </span>
      )}
      <span className="truncate font-heading text-lg font-semibold leading-tight">
        {site.profile.name}
      </span>
    </Link>
  );
}

export function ProductImage({
  product,
  className,
  sizes = '(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw',
}: {
  product: SiteCardProduct;
  className?: string;
  sizes?: string;
}) {
  return product.image ? (
    <Image
      src={product.image.card}
      alt={product.image.alt ?? product.name}
      fill
      sizes={sizes}
      className={cn('object-cover', className)}
    />
  ) : (
    <span className="flex size-full items-center justify-center text-sm text-muted">
      No photo yet
    </span>
  );
}

export function PriceLine({
  product,
  className,
}: {
  product: SiteCardProduct;
  className?: string;
}) {
  const price = priceText(product);
  const moq = moqText(product);
  return (
    <p className={cn('text-sm', className)}>
      <span className="font-semibold text-navy">{price ?? 'Price on request'}</span>
      {moq ? <span className="text-teal"> · MOQ {moq}</span> : null}
    </p>
  );
}

/** Verified facts from the company's marketplace data, plus uploaded certificates. */
export function credentials(
  site: SiteContent,
): { icon: ReactNode; title: string; detail?: string }[] {
  const p = site.profile;
  const years = yearsSince(p.yearEstablished);
  return [
    ...(p.isVerified
      ? [{ icon: <BadgeCheck />, title: 'Verified supplier', detail: 'Checked by Digimart 360' }]
      : []),
    ...(p.gstNumber
      ? [
          {
            icon: <ShieldCheck />,
            title: p.gstVerified ? 'GST verified' : 'GST registered',
            detail: p.gstNumber,
          },
        ]
      : []),
    ...(p.iecCode
      ? [{ icon: <Globe2 />, title: 'Importer-Exporter Code', detail: p.iecCode }]
      : []),
    ...(years
      ? [
          {
            icon: <CalendarDays />,
            title: `${years}+ years in business`,
            detail: `Since ${p.yearEstablished}`,
          },
        ]
      : []),
    ...(p.rating.count
      ? [
          {
            icon: <Star />,
            title: `${p.rating.average?.toFixed(1)} / 5 buyer rating`,
            detail: `${p.rating.count} reviews on Digimart 360`,
          },
        ]
      : []),
    ...site.theme.certificates.map((c) => ({
      icon: c.image ? <FileCheck2 /> : <Award />,
      title: c.name,
      detail: c.issuer,
    })),
  ];
}

export function CredentialList({ site, className }: { site: SiteContent; className?: string }) {
  const items = credentials(site);
  if (items.length === 0) return null;
  return (
    <ul className={cn('grid gap-4 sm:grid-cols-2 lg:grid-cols-3', className)}>
      {items.map((item) => (
        <li key={item.title} className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-brand-strong shadow-neu-inset [&>svg]:size-5"
          >
            {item.icon}
          </span>
          <span>
            <span className="block font-semibold text-navy">{item.title}</span>
            {item.detail ? <span className="block text-sm text-teal">{item.detail}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ContactList({ site, className }: { site: SiteContent; className?: string }) {
  const c = site.contact;
  const phone = c.phone?.replace(/\s/g, '');
  const rows = [
    c.person ? { icon: <User />, label: 'Contact person', value: c.person } : null,
    phone ? { icon: <Phone />, label: 'Phone', value: c.phone, href: `tel:${phone}` } : null,
    c.email ? { icon: <Mail />, label: 'Email', value: c.email, href: `mailto:${c.email}` } : null,
    c.address ? { icon: <MapPin />, label: 'Address', value: c.address } : null,
  ].filter(Boolean) as { icon: ReactNode; label: string; value: string; href?: string }[];
  return (
    <dl className={cn('flex flex-col gap-4', className)}>
      {rows.map((row) => (
        <div key={row.label} className="flex items-start gap-3">
          <dt className="flex items-center gap-2 text-teal">
            <span aria-hidden="true" className="[&>svg]:size-5">
              {row.icon}
            </span>
            <span className="sr-only">{row.label}</span>
          </dt>
          <dd className="min-w-0 break-words">
            {row.href ? (
              <a href={row.href} className="font-medium text-brand-strong hover:underline">
                {row.value}
              </a>
            ) : (
              row.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Company facts table (flat, for readability). */
export function FactsTable({ site }: { site: SiteContent }) {
  const p = site.profile;
  const rows: [string, string | null][] = [
    ['Business type', businessType(p.businessType)],
    ['Established', p.yearEstablished ? String(p.yearEstablished) : null],
    ['Employees', p.employeeCount],
    ['Annual turnover', p.annualTurnover],
    ['Location', [p.city, p.state, p.country].filter(Boolean).join(', ')],
    ['GSTIN', p.gstNumber],
    ['IEC', p.iecCode],
    [
      'Export markets',
      p.isExporter && p.exportCountries.length ? p.exportCountries.join(', ') : null,
    ],
    ['Response rate', p.responseRate !== null ? `${p.responseRate}% within 24 hours` : null],
  ];
  return (
    <dl className="divide-y divide-shadow-dark text-sm">
      {rows
        .filter((row): row is [string, string] => Boolean(row[1]))
        .map(([label, value]) => (
          <div key={label} className="grid grid-cols-[minmax(0,10rem)_1fr] gap-4 py-2.5">
            <dt className="text-teal">{label}</dt>
            <dd className="font-medium text-navy">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

/** About text as paragraphs (plain text: never rendered as HTML). */
export function Paragraphs({ text, limit }: { text: string | null; limit?: number }) {
  if (!text) return null;
  const parts = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const shown = limit ? parts.slice(0, limit) : parts;
  return (
    <div className="flex flex-col gap-3 leading-relaxed text-navy">
      {shown.map((part, i) => (
        <p key={i}>{part}</p>
      ))}
    </div>
  );
}

/** "Powered by Digimart 360" on plans below Platinum. */
export function PoweredBy({ site, className }: { site: SiteContent; className?: string }) {
  if (!site.poweredBy) return null;
  return (
    <p className={cn('text-xs', className)}>
      Powered by{' '}
      <a
        href={`${process.env.NEXT_PUBLIC_SITE_URL ?? 'https://digimart360.com'}/sell?utm_source=seller-site`}
        className="font-semibold underline-offset-2 hover:underline"
      >
        Digimart 360
      </a>
    </p>
  );
}

export function SocialLinks({ site, className }: { site: SiteContent; className?: string }) {
  const links = Object.entries(site.theme.social).filter((entry): entry is [string, string] =>
    Boolean(entry[1]),
  );
  if (links.length === 0) return null;
  const names: Record<string, string> = {
    facebook: 'Facebook',
    instagram: 'Instagram',
    linkedin: 'LinkedIn',
    youtube: 'YouTube',
    x: 'X',
  };
  return (
    <ul className={cn('flex flex-wrap gap-x-4 gap-y-1 text-sm', className)}>
      {links.map(([key, href]) => (
        <li key={key}>
          <a href={href} rel="noopener noreferrer" target="_blank" className="hover:underline">
            {names[key] ?? key}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function copyright(site: SiteContent): string {
  return `© ${new Date().getFullYear()} ${site.profile.name}`;
}
