import { buttonClasses, cn } from '@digimart/ui';
import { BadgeCheck, Globe2, Package, Ship } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { moqText, priceText, yearsSince } from '@/lib/format';
import type { SiteContent } from '@/lib/sites/data';
import { copyright, PoweredBy, ProductImage, SiteLogo, SocialLinks } from '../blocks';
import { SiteMenu } from '../site-menu';
import type { SiteTemplate } from '../types';

const n = (value: number) => new Intl.NumberFormat('en-IN').format(value);

function keyFigures(site: SiteContent): { value: string; label: string }[] {
  const years = yearsSince(site.profile.yearEstablished);
  return [
    ...(years ? [{ value: `${years}+`, label: 'years exporting and supplying' }] : []),
    ...(site.profile.exportCountries.length
      ? [{ value: String(site.profile.exportCountries.length), label: 'export markets' }]
      : []),
    { value: n(site.productCount), label: site.productCount === 1 ? 'product' : 'products' },
    ...(site.profile.responseRate !== null
      ? [{ value: `${site.profile.responseRate}%`, label: 'enquiries answered in 24 h' }]
      : []),
  ];
}

/**
 * Export Pro v1: global-trade focused. Credentials strip, hero with key figures, an export
 * markets band, product cards that lead with MOQ, and a bulk/export enquiry call to action.
 */
export const exportProV1: SiteTemplate = {
  id: 'export-pro',
  version: 'v1',
  rootClass: 'bg-surface text-navy',
  section: 'mx-auto w-full max-w-7xl px-4 py-14 lg:px-6',
  panel: 'rounded-card bg-surface p-6 shadow-neu-raised-sm',
  productGrid: 'grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3',

  Shell({ site, nav, children }) {
    const p = site.profile;
    const strip = [
      p.isExporter ? 'Exporter' : null,
      p.iecCode ? `IEC ${p.iecCode}` : null,
      p.gstVerified ? 'GST verified' : p.gstNumber ? 'GST registered' : null,
      p.isVerified ? 'Verified on Digimart 360' : null,
    ].filter(Boolean);
    return (
      <>
        {strip.length ? (
          <div className="bg-brand-strong text-xs font-medium text-white">
            <p className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 lg:px-6">
              <BadgeCheck aria-hidden="true" className="size-4" />
              {strip.join(' · ')}
            </p>
          </div>
        ) : null}
        <header className="sticky top-0 z-30 bg-surface/95 shadow-neu-raised-sm backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 lg:px-6">
            <SiteLogo site={site} />
            <SiteMenu
              nav={nav}
              linkClass="rounded-full px-3 py-2 text-sm font-medium text-navy hover:bg-white/60 aria-[current=page]:bg-navy aria-[current=page]:text-white"
              cta={{ href: '/contact', label: 'Request a quote' }}
            />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="outline-none">
          {children}
        </main>
        <footer className="mt-14 bg-navy text-white">
          <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 md:grid-cols-4 lg:px-6">
            <div className="md:col-span-2">
              <p className="font-heading text-xl font-semibold">{p.name}</p>
              {site.theme.tagline ? (
                <p className="mt-2 max-w-md text-sm text-white/85">{site.theme.tagline}</p>
              ) : null}
              {p.exportCountries.length ? (
                <p className="mt-4 text-sm text-white/85">
                  <Ship aria-hidden="true" className="mr-1.5 inline size-4" />
                  Shipping to {p.exportCountries.join(', ')}
                </p>
              ) : null}
            </div>
            <nav aria-label="Footer">
              <ul className="flex flex-col gap-2 text-sm">
                {nav.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className="hover:underline">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="flex flex-col gap-1 text-sm text-white/90">
              {site.contact.phone ? <p>{site.contact.phone}</p> : null}
              {site.contact.email ? <p>{site.contact.email}</p> : null}
              {site.contact.address ? <p className="mt-2">{site.contact.address}</p> : null}
              <SocialLinks site={site} className="mt-3" />
            </div>
          </div>
          <div className="border-t border-white/15">
            <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-2 px-4 py-4 text-xs text-white/80 lg:px-6">
              <p>{copyright(site)}</p>
              <PoweredBy site={site} className="text-white/80" />
            </div>
          </div>
        </footer>
      </>
    );
  },

  Hero({ site }) {
    const slide = site.hero[0];
    return (
      <div className="relative isolate overflow-hidden bg-navy text-white">
        {slide ? (
          <Image
            src={slide.image.full}
            alt=""
            fill
            priority
            sizes="100vw"
            className="-z-10 object-cover opacity-30"
          />
        ) : null}
        <div className="mx-auto max-w-7xl px-4 py-16 sm:py-24 lg:px-6">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm">
            <Globe2 aria-hidden="true" className="size-4" />
            {site.profile.isExporter ? 'Manufacturer and exporter' : 'Supplier'} ·{' '}
            {site.profile.city}, India
          </p>
          <h1 className="mt-4 max-w-3xl font-heading text-4xl font-semibold leading-tight sm:text-5xl">
            {slide?.title ?? site.profile.name}
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-white/90">
            {slide?.subtitle ??
              site.theme.tagline ??
              'Bulk supply with documentation for domestic and export orders.'}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/contact" className={buttonClasses({ variant: 'accent' })}>
              Request a quote
            </Link>
            <Link
              href="/products"
              className="inline-flex items-center rounded-control border-2 border-white px-5 py-2.5 font-semibold text-white hover:bg-white hover:text-navy"
            >
              View catalogue
            </Link>
          </div>
          <dl className="mt-12 grid max-w-3xl grid-cols-2 gap-4 sm:grid-cols-4">
            {keyFigures(site).map((figure) => (
              <div key={figure.label} className="flex flex-col rounded-card bg-white/10 p-4">
                <dt className="text-sm text-white/85">{figure.label}</dt>
                <dd className="order-first font-heading text-3xl font-semibold">{figure.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    );
  },

  HomeExtras({ site }) {
    if (!site.profile.exportCountries.length) return null;
    return (
      <section aria-labelledby="markets" className="border-b border-shadow-dark">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-6 lg:px-6">
          <h2 id="markets" className="flex items-center gap-2 font-heading font-semibold">
            <Ship aria-hidden="true" className="size-5 text-brand-strong" />
            Export markets
          </h2>
          <ul className="flex flex-wrap gap-2">
            {site.profile.exportCountries.map((country) => (
              <li key={country} className="rounded-full px-3 py-1 text-sm shadow-neu-raised-sm">
                {country}
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  },

  Heading({ title, subtitle, as = 'h2', action }) {
    const Tag = as;
    return (
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
        <div>
          <span aria-hidden="true" className="mb-3 block h-1 w-12 rounded-full bg-accent" />
          <Tag
            className={cn(
              'font-heading font-semibold',
              as === 'h1' ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl',
            )}
          >
            {title}
          </Tag>
          {subtitle ? <p className="mt-2 max-w-2xl text-teal">{subtitle}</p> : null}
        </div>
        {action}
      </div>
    );
  },

  ProductCard({ product }) {
    const moq = moqText(product);
    const price = priceText(product);
    return (
      <article className="group relative flex gap-4 rounded-card bg-surface p-3 shadow-neu-raised-sm transition-shadow duration-200 ease-neu hover:shadow-neu-raised">
        <div className="relative size-28 shrink-0 overflow-hidden rounded-control bg-white">
          <ProductImage product={product} sizes="112px" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 py-1">
          <h3 className="font-semibold leading-snug">
            <Link
              href={`/products/${product.slug}`}
              className="after:absolute after:inset-0 hover:text-brand-strong"
            >
              {product.name}
            </Link>
          </h3>
          {moq ? (
            <p className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-strong">
              <Package aria-hidden="true" className="size-4" />
              MOQ {moq}
            </p>
          ) : null}
          <p className="text-sm text-teal">{price ?? 'FOB / CIF price on request'}</p>
        </div>
      </article>
    );
  },

  Categories({ categories, active }) {
    return (
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {categories.map((c) => (
          <li key={c.slug}>
            <Link
              href={`/products?category=${c.slug}`}
              aria-current={active === c.slug ? 'page' : undefined}
              className="flex h-full flex-col rounded-card p-4 shadow-neu-raised-sm hover:shadow-neu-raised aria-[current=page]:shadow-neu-inset"
            >
              <span className="font-semibold">{c.name}</span>
              <span className="mt-1 text-sm text-teal">
                {c.count} {c.count === 1 ? 'product' : 'products'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    );
  },

  ContactCta({ site }) {
    return (
      <div className="mx-auto max-w-7xl px-4 lg:px-6">
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-card bg-navy p-8 text-white sm:p-10">
          <div className="max-w-xl">
            <h2 className="font-heading text-2xl font-semibold sm:text-3xl">
              Bulk and export enquiries
            </h2>
            <p className="mt-2 text-white/90">
              Share your quantity, destination port and Incoterms. {site.profile.name} will send a
              quotation with documentation details.
            </p>
          </div>
          <Link href="/contact" className={buttonClasses({ variant: 'accent' })}>
            Request a quote
          </Link>
        </div>
      </div>
    );
  },
};
