import { buttonClasses, cn } from '@digimart/ui';
import { ArrowRight, Mail, Phone } from 'lucide-react';
import Link from 'next/link';
import { HeroSlider } from '@/components/home/hero-slider';
import type { SiteContent } from '@/lib/sites/data';
import {
  businessType,
  copyright,
  PoweredBy,
  PriceLine,
  ProductImage,
  SiteLogo,
  SocialLinks,
} from '../blocks';
import { SiteMenu } from '../site-menu';
import type { SiteTemplate } from '../types';

/**
 * Classic Industrial v1: bold and structured. Navy contact bar, raised header with uppercase
 * navigation, full-width hero, headings with a brand rule, raised product cards.
 */
export const classicIndustrialV1: SiteTemplate = {
  id: 'classic-industrial',
  version: 'v1',
  rootClass: 'bg-surface text-navy',
  section: 'mx-auto w-full max-w-7xl px-4 py-12 lg:px-6',
  panel: 'rounded-card bg-surface p-6 shadow-neu-raised',
  productGrid: 'grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-6',

  Shell({ site, nav, children }) {
    const phone = site.contact.phone;
    return (
      <>
        <div className="bg-navy text-sm text-white">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2 lg:px-6">
            <p className="truncate">
              {businessType(site.profile.businessType)} · {site.profile.city}, {site.profile.state}
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              {phone ? (
                <a
                  href={`tel:${phone.replace(/\s/g, '')}`}
                  className="inline-flex items-center gap-1.5 hover:underline"
                >
                  <Phone aria-hidden="true" className="size-4" />
                  {phone}
                </a>
              ) : null}
              {site.contact.email ? (
                <a
                  href={`mailto:${site.contact.email}`}
                  className="hidden items-center gap-1.5 hover:underline sm:inline-flex"
                >
                  <Mail aria-hidden="true" className="size-4" />
                  {site.contact.email}
                </a>
              ) : null}
            </div>
          </div>
        </div>
        <header className="sticky top-0 z-30 bg-surface shadow-neu-raised-sm">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 lg:px-6">
            <SiteLogo site={site} />
            <SiteMenu
              nav={nav}
              linkClass="rounded-control px-3 py-2 text-sm font-semibold uppercase tracking-wide text-navy hover:text-brand-strong aria-[current=page]:text-brand-strong aria-[current=page]:shadow-neu-inset"
              cta={{ href: '/contact', label: 'Get a quote' }}
            />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="outline-none">
          {children}
        </main>
        <footer className="mt-12 bg-navy text-white">
          <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:grid-cols-3 lg:px-6">
            <div>
              <p className="font-heading text-lg font-semibold">{site.profile.name}</p>
              {site.theme.tagline ? (
                <p className="mt-2 text-sm text-white/85">{site.theme.tagline}</p>
              ) : null}
              <SocialLinks site={site} className="mt-4 text-white/90" />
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
            <div className="text-sm text-white/90">
              {site.contact.address ? <p>{site.contact.address}</p> : null}
              {site.contact.phone ? <p className="mt-2">{site.contact.phone}</p> : null}
              {site.contact.email ? <p>{site.contact.email}</p> : null}
            </div>
          </div>
          <div className="border-t border-white/15">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-white/80 lg:px-6">
              <p>{copyright(site)}</p>
              <PoweredBy site={site} className="text-white/80" />
            </div>
          </div>
        </footer>
      </>
    );
  },

  Hero({ site }) {
    if (site.hero.length) {
      return (
        <div className="mx-auto max-w-7xl px-4 pt-6 lg:px-6">
          <h1 className="sr-only">{site.profile.name}</h1>
          <HeroSlider banners={site.hero} />
        </div>
      );
    }
    return (
      <div className="bg-navy text-white">
        <div className="mx-auto max-w-7xl px-4 py-16 lg:px-6">
          <h1 className="max-w-3xl font-heading text-3xl font-bold uppercase tracking-tight sm:text-5xl">
            {site.profile.name}
          </h1>
          {site.theme.tagline ? (
            <p className="mt-4 max-w-2xl text-lg text-white/90">{site.theme.tagline}</p>
          ) : null}
          <Link
            href="/products"
            className={buttonClasses({ variant: 'accent', className: 'mt-6' })}
          >
            View our products
          </Link>
        </div>
      </div>
    );
  },

  Heading({ title, subtitle, as = 'h2', action }) {
    const Tag = as;
    return (
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="border-l-4 border-brand pl-4">
          <Tag
            className={cn(
              'font-heading font-bold uppercase tracking-tight',
              as === 'h1' ? 'text-3xl' : 'text-2xl',
            )}
          >
            {title}
          </Tag>
          {subtitle ? <p className="mt-1 text-teal">{subtitle}</p> : null}
        </div>
        {action}
      </div>
    );
  },

  ProductCard({ product }) {
    return (
      <article className="group relative flex flex-col overflow-hidden rounded-card bg-surface shadow-neu-raised-sm transition-shadow duration-200 ease-neu hover:shadow-neu-raised">
        <div className="relative aspect-square bg-white">
          <ProductImage product={product} />
        </div>
        <div className="flex flex-1 flex-col gap-2 p-4">
          <h3 className="font-semibold leading-snug">
            <Link
              href={`/products/${product.slug}`}
              className="after:absolute after:inset-0 hover:text-brand-strong"
            >
              {product.name}
            </Link>
          </h3>
          <PriceLine product={product} className="mt-auto" />
        </div>
      </article>
    );
  },

  Categories({ categories, active }) {
    return (
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((c) => (
          <li key={c.slug}>
            <Link
              href={`/products?category=${c.slug}`}
              aria-current={active === c.slug ? 'page' : undefined}
              className="flex items-center justify-between gap-3 rounded-control bg-surface px-4 py-3 font-semibold shadow-neu-raised-sm hover:text-brand-strong aria-[current=page]:shadow-neu-inset"
            >
              <span>{c.name}</span>
              <span className="text-sm font-normal text-teal">{c.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    );
  },

  ContactCta({ site }: { site: SiteContent }) {
    return (
      <div className="bg-brand-strong text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-10 lg:px-6">
          <div>
            <h2 className="font-heading text-2xl font-bold uppercase">Need a quotation?</h2>
            <p className="mt-1 text-white/90">
              Tell {site.profile.name} what you need: quantities, specifications and delivery.
            </p>
          </div>
          <Link href="/contact" className={buttonClasses({ variant: 'accent' })}>
            Send an enquiry <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </div>
    );
  },
};
