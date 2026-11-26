import { APP_NAME } from '@digimart/shared';
import { buttonClasses, Carousel } from '@digimart/ui';
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  ClipboardList,
  Globe2,
  Handshake,
  MessageSquareQuote,
  PackageSearch,
  Rocket,
  Search,
  Smartphone,
  Store,
  TrendingUp,
  Users,
} from 'lucide-react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Home } from '@/lib/catalog';
import { BuyLeadItem, CompanyTileFor, ProductTileFor } from '../catalog/grids';
import { QuickRequirementForm, type QuickViewer } from './quick-requirement';

export function SectionHeading({
  id,
  title,
  action,
  description,
}: {
  id: string;
  title: string;
  action?: { href: string; label: string };
  description?: string;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 id={id} className="text-xl font-semibold sm:text-2xl">
          {title}
        </h2>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {action ? (
        <Link
          href={action.href}
          className="inline-flex items-center gap-1 text-sm font-semibold text-brand-strong hover:underline"
        >
          {action.label}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      ) : null}
    </div>
  );
}

function Section({
  id,
  children,
  className,
}: {
  id: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={id}
      className={`mx-auto mt-14 max-w-7xl px-4 lg:px-6 ${className ?? ''}`}
    >
      {children}
    </section>
  );
}

/* 2 ─ Action strip */

export function ActionStrip({ viewer }: { viewer: QuickViewer | null }) {
  const t = useTranslations('Home');
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <QuickRequirementForm viewer={viewer} />
      <div className="flex flex-col gap-2 rounded-card bg-surface p-5 shadow-neu-raised-sm">
        <span
          aria-hidden="true"
          className="flex size-11 items-center justify-center rounded-full text-brand-strong shadow-neu-inset"
        >
          <Store className="size-5" />
        </span>
        <h2 className="text-lg font-semibold">{t('startSelling')}</h2>
        <p className="text-sm text-muted">
          List your products for free and get buyer enquiries every day.
        </p>
        <Link
          href="/seller/onboarding"
          className={buttonClasses({
            variant: 'primary',
            size: 'sm',
            className: 'mt-1 self-start',
          })}
        >
          List your products
        </Link>
      </div>
    </div>
  );
}

/* 3 ─ Trust stats */

const STAT_ICONS: Record<string, ReactNode> = {
  products: <PackageSearch />,
  suppliers: <BadgeCheck />,
  buyers: <Users />,
  cities: <Globe2 />,
};

export function TrustStats({ stats }: { stats: Home['stats'] }) {
  if (stats.length === 0) return null;
  return (
    <section aria-label="Digimart 360 in numbers" className="mx-auto mt-10 max-w-7xl px-4 lg:px-6">
      <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((stat) => (
          <li
            key={stat.key}
            className="flex items-center gap-4 rounded-card bg-surface p-5 shadow-neu-raised-sm"
          >
            <span
              aria-hidden="true"
              className="flex size-12 shrink-0 items-center justify-center rounded-full text-brand-strong shadow-neu-inset [&>svg]:size-6"
            >
              {STAT_ICONS[stat.key] ?? <TrendingUp />}
            </span>
            <span className="flex flex-col">
              <span className="font-heading text-2xl font-semibold">{stat.value}</span>
              <span className="text-sm text-muted">{stat.label}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* 4 ─ Trending categories */

export function TrendingCategories({ categories }: { categories: Home['trendingCategories'] }) {
  const t = useTranslations('Home');
  if (categories.length === 0) return null;
  return (
    <Section id="trending">
      <SectionHeading
        id="trending"
        title={t('trending')}
        action={{ href: '/categories', label: 'All categories' }}
      />
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {categories.map((category) => (
          <li key={category.id}>
            <Link
              href={`/category/${category.slug}`}
              className="group flex flex-col items-center gap-3 rounded-card bg-surface p-4 text-center shadow-neu-raised-sm transition-shadow hover:shadow-neu-raised"
            >
              <span className="relative size-20 overflow-hidden rounded-full bg-white shadow-neu-inset">
                {category.image ? (
                  <Image
                    src={category.image.thumb}
                    alt=""
                    fill
                    unoptimized
                    sizes="80px"
                    className="object-cover transition-transform group-hover:scale-105"
                  />
                ) : null}
              </span>
              <span className="text-sm font-medium text-navy group-hover:text-brand-strong">
                {category.name}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* 5 ─ Browse by category (stacked rows) */

/** The homepage shows this many categories; "All categories" lists the rest. */
const HOME_BROWSE_LIMIT = 12;

export function BrowseCategories({ categories }: { categories: Home['browseCategories'] }) {
  const t = useTranslations('Home');
  if (categories.length === 0) return null;
  const shown = categories.slice(0, HOME_BROWSE_LIMIT);
  return (
    <Section id="browse">
      <SectionHeading id="browse" title={t('browse')} />
      <ul className="grid gap-5 md:grid-cols-2">
        {shown.map((category) => (
          <li
            key={category.id}
            className="flex gap-4 rounded-card bg-surface p-4 shadow-neu-raised-sm"
          >
            <Link
              href={`/category/${category.slug}`}
              className="relative hidden aspect-square w-32 shrink-0 overflow-hidden rounded-control bg-white sm:block"
              aria-hidden="true"
              tabIndex={-1}
            >
              {category.image ? (
                <Image
                  src={category.image.card}
                  alt=""
                  fill
                  unoptimized
                  sizes="128px"
                  className="object-cover"
                />
              ) : null}
            </Link>
            <div className="flex min-w-0 flex-1 flex-col">
              <h3 className="font-semibold">
                <Link href={`/category/${category.slug}`} className="hover:text-brand-strong">
                  {category.name}
                </Link>
              </h3>
              <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                {category.children.map((child) => (
                  <li key={child.slug}>
                    <Link
                      href={`/category/${child.slug}`}
                      className="text-sm text-teal hover:text-brand-strong hover:underline"
                    >
                      {child.name}
                    </Link>
                  </li>
                ))}
              </ul>
              <Link
                href={`/category/${category.slug}`}
                className="mt-auto pt-2 text-sm font-semibold text-brand-strong hover:underline"
              >
                View all<span className="sr-only"> in {category.name}</span> →
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {categories.length > shown.length ? (
        <div className="mt-6 flex justify-center">
          <Link href="/categories" className={buttonClasses({ variant: 'primary', size: 'lg' })}>
            {t('browseAll', { count: categories.length })}
          </Link>
        </div>
      ) : null}
    </Section>
  );
}

/* 6 ─ Featured products */

export function FeaturedProducts({ products }: { products: Home['featuredProducts'] }) {
  const t = useTranslations('Home');
  if (products.length === 0) return null;
  return (
    <Section id="featured">
      <SectionHeading
        id="featured"
        title={t('featured')}
        action={{ href: '/search?type=products', label: 'View all' }}
      />
      <Carousel label="Featured products" itemClassName="w-[46%] sm:w-[31%] lg:w-[23%] xl:w-[19%]">
        {products.map((product) => (
          <ProductTileFor key={product.id} product={product} />
        ))}
      </Carousel>
    </Section>
  );
}

/* 7 ─ Latest buy leads */

export function LatestBuyLeads({ leads }: { leads: Home['latestBuyLeads'] }) {
  const t = useTranslations('Home');
  if (leads.length === 0) return null;
  return (
    <Section id="buy-leads">
      <SectionHeading
        id="buy-leads"
        title={t('buyLeads')}
        description="Fresh requirements from buyers across India."
        action={{ href: '/buy-leads', label: 'View all buy leads' }}
      />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {leads.map((lead) => (
          <li key={lead.id}>
            <BuyLeadItem lead={lead} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* 8 ─ Top exporters */

export function TopExporters({ companies }: { companies: Home['topExporters'] }) {
  const t = useTranslations('Home');
  if (companies.length === 0) return null;
  return (
    <Section id="exporters">
      <SectionHeading
        id="exporters"
        title={t('exporters')}
        action={{ href: '/search?type=companies&exporter=true&verified=true', label: 'View all' }}
      />
      <Carousel label="Top exporters" itemClassName="w-[85%] sm:w-[46%] lg:w-[31%] xl:w-[24%]">
        {companies.map((company) => (
          <CompanyTileFor key={company.id} company={company} />
        ))}
      </Carousel>
    </Section>
  );
}

/* 9 ─ Premium brands */

export function BrandsStrip({ brands }: { brands: Home['brands'] }) {
  const t = useTranslations('Home');
  if (brands.length === 0) return null;
  // Rendered twice for a seamless loop; the copy is hidden from assistive tech.
  const row = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined} className="flex shrink-0 items-center gap-6 pr-6">
      {brands.map((brand) => (
        <li key={brand.id} className="shrink-0">
          <Image
            src={brand.logo}
            alt={hidden ? '' : brand.name}
            width={160}
            height={60}
            unoptimized
            className="h-14 w-auto rounded-control bg-surface opacity-80 grayscale transition duration-300 hover:opacity-100 hover:grayscale-0"
          />
        </li>
      ))}
    </ul>
  );
  return (
    <Section id="brands">
      <SectionHeading id="brands" title={t('brands')} />
      <div className="group overflow-hidden rounded-card py-4 shadow-neu-inset">
        <div className="flex w-max animate-marquee group-hover:[animation-play-state:paused] motion-reduce:animate-none">
          {row(false)}
          {row(true)}
        </div>
      </div>
    </Section>
  );
}

/* 10 ─ How it works */

const BUYER_STEPS = [
  {
    icon: <Search />,
    title: 'Search or post',
    text: 'Find products or post your requirement in a minute.',
  },
  {
    icon: <ClipboardList />,
    title: 'Get quotes',
    text: 'Verified suppliers send you competitive quotations.',
  },
  {
    icon: <Handshake />,
    title: 'Deal',
    text: 'Compare, negotiate on chat and close the best deal.',
  },
];
const SELLER_STEPS = [
  {
    icon: <Store />,
    title: 'List',
    text: 'Create your company profile and list products for free.',
  },
  {
    icon: <Users />,
    title: 'Get leads',
    text: 'Receive enquiries and matching buy leads every day.',
  },
  { icon: <Rocket />, title: 'Grow', text: 'Send quotes, win orders and reach new markets.' },
];

function Steps({ title, steps }: { title: string; steps: typeof BUYER_STEPS }) {
  return (
    <div className="rounded-card bg-surface p-6 shadow-neu-raised-sm">
      <h3 className="text-lg font-semibold">{title}</h3>
      <ol className="mt-4 grid gap-4 sm:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="flex flex-col gap-2">
            <span
              aria-hidden="true"
              className="flex size-11 items-center justify-center rounded-full text-brand-strong shadow-neu-inset [&>svg]:size-5"
            >
              {step.icon}
            </span>
            <span className="font-semibold">
              {index + 1}. {step.title}
            </span>
            <span className="text-sm text-muted">{step.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function HowItWorks() {
  const t = useTranslations('Home');
  return (
    <Section id="how">
      <SectionHeading id="how" title={t('how', { name: APP_NAME })} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Steps title={t('forBuyers')} steps={BUYER_STEPS} />
        <Steps title={t('forSellers')} steps={SELLER_STEPS} />
      </div>
    </Section>
  );
}

/* 11 ─ Explore by city */

export function ExploreCities({ cities }: { cities: Home['topCities'] }) {
  const t = useTranslations('Home');
  if (cities.length === 0) return null;
  return (
    <Section id="cities">
      <SectionHeading id="cities" title={t('cities')} />
      <ul className="flex flex-wrap gap-3">
        {cities.map((city) => (
          <li key={city.name}>
            <Link
              href={`/search?type=companies&city=${encodeURIComponent(city.name)}`}
              className="inline-flex items-center gap-2 rounded-full bg-surface px-4 py-2 text-sm shadow-neu-raised-sm transition-shadow hover:shadow-neu-raised"
            >
              <Building2 aria-hidden="true" className="size-4 text-teal" />
              <span className="font-medium">{city.name}</span>
              <span className="text-muted">{city.companyCount}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* 12 ─ Testimonials */

export function Testimonials({ testimonials }: { testimonials: Home['testimonials'] }) {
  const t = useTranslations('Home');
  if (testimonials.length === 0) return null;
  return (
    <Section id="testimonials">
      <SectionHeading id="testimonials" title={t('testimonials')} />
      <Carousel label="Testimonials" itemClassName="w-[85%] sm:w-[46%] lg:w-[31%]">
        {testimonials.map((t) => (
          <figure
            key={t.id}
            className="flex h-full flex-col gap-3 rounded-card bg-surface p-6 shadow-neu-raised-sm"
          >
            <MessageSquareQuote aria-hidden="true" className="size-6 text-brand-strong" />
            <blockquote className="text-[15px] leading-relaxed">“{t.quote}”</blockquote>
            <figcaption className="mt-auto text-sm">
              <span className="font-semibold">{t.name}</span>
              <span className="text-muted">
                {t.company ? `, ${t.company}` : ''} · {t.role === 'BUYER' ? 'Buyer' : 'Seller'}
              </span>
            </figcaption>
          </figure>
        ))}
      </Carousel>
    </Section>
  );
}

/* 13 + 14 ─ Websites and app banners */

export function PromoBanners() {
  const t = useTranslations('Home');
  return (
    <section
      aria-label="More from Digimart 360"
      className="mx-auto mt-14 grid max-w-7xl gap-5 px-4 lg:grid-cols-2 lg:px-6"
    >
      <div className="flex flex-col gap-3 rounded-card bg-navy p-6 text-white shadow-neu-raised sm:p-8">
        <Globe2 aria-hidden="true" className="size-8" />
        <h2 className="font-heading text-2xl font-semibold">{t('website')}</h2>
        <p className="text-white/90">
          Turn your Digimart 360 profile into a branded website on your own domain, with enquiries
          landing in your inbox.
        </p>
        <Link
          href="/sell#websites"
          className={buttonClasses({ variant: 'accent', className: 'mt-2 self-start' })}
        >
          Learn more
        </Link>
      </div>
      <div className="flex flex-col gap-3 rounded-card bg-surface p-6 shadow-neu-raised sm:p-8">
        <Smartphone aria-hidden="true" className="size-8 text-brand-strong" />
        <h2 className="font-heading text-2xl font-semibold">{t('onTheGo')}</h2>
        <p className="text-teal">
          The Digimart 360 Android app is coming soon: browse, enquire and reply to leads from
          anywhere.
        </p>
        <p className="mt-2 inline-flex self-start rounded-full px-4 py-2 text-sm font-medium text-muted shadow-neu-inset">
          Coming soon on Google Play
        </p>
      </div>
    </section>
  );
}
