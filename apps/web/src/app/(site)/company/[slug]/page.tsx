import { BUSINESS_TYPE_LABELS } from '@digimart/shared';
import { Badge, buttonClasses, PlanBadge, cn, EmptyState, Rating } from '@digimart/ui';
import { BookOpen, Building2, CalendarDays, MapPin } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { ProductGrid } from '@/components/catalog/grids';
import { PageLinks } from '@/components/catalog/page-links';
import { ViewBeacon } from '@/components/catalog/view-beacon';
import { ContactSupplier } from '@/components/leads/contact-supplier';
import { EnquiryButton, type EnquiryViewer } from '@/components/leads/enquiry-dialog';
import { SaveButton } from '@/components/leads/save-button';
import { JsonLd } from '@/components/seo/json-ld';
import { getCurrentUser } from '@/lib/auth/session';
import {
  getCompany,
  getCompanyProducts,
  getCompanyReviews,
  type CompanyProfile,
} from '@/lib/catalog';
import { enquiryViewer } from '@/lib/enquiry';
import { getPublicFlipbook } from '@/lib/flipbook';
import { locationText, requirementHref, yearsSince } from '@/lib/format';
import { organizationJsonLd } from '@/lib/seo';
import { ReviewItem } from '../../product/[slug]/reviews';

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const TABS = [
  { id: 'products', label: 'Products' },
  { id: 'about', label: 'About' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'contact', label: 'Contact' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const company = await getCompany(slug);
  if (!company) return { title: 'Company not found' };
  const tab = one((await searchParams).tab);
  const type = BUSINESS_TYPE_LABELS[company.businessType];
  return {
    title: `${company.name}, ${company.city} – ${type}`,
    description:
      company.summary ??
      `${company.name} is a ${type.toLowerCase()} in ${locationText(company)} with ${company.productCount} products on Digimart 360.`,
    alternates: { canonical: `/company/${company.slug}` },
    robots: tab && tab !== 'products' ? { index: false, follow: true } : undefined,
    openGraph: {
      images: company.banner
        ? [{ url: company.banner.full }]
        : company.logo
          ? [{ url: company.logo.full }]
          : undefined,
    },
  };
}

function AboutTab({ company }: { company: CompanyProfile }) {
  const rows: [string, string | null][] = [
    ['Business type', BUSINESS_TYPE_LABELS[company.businessType]],
    ['Year established', company.yearEstablished ? String(company.yearEstablished) : null],
    ['Employees', company.employeeCount],
    ['Annual turnover', company.annualTurnover],
    ['GST number', company.gstNumber],
    ['IEC code', company.iecCode],
    [
      'Export countries',
      company.exportCountries.length ? company.exportCountries.join(', ') : null,
    ],
    ['Member since', String(company.memberSince)],
  ];
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div>
        <h2 className="text-xl font-semibold">About {company.name}</h2>
        <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed">
          {company.about ?? 'This supplier has not added a description yet.'}
        </p>
      </div>
      <dl className="divide-y divide-shadow-dark rounded-card border border-shadow-dark">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="grid grid-cols-2 gap-3 px-4 py-3 text-sm">
              <dt className="text-muted">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}

function ContactTab({
  company,
  viewer,
  loginHref,
}: {
  company: CompanyProfile;
  viewer: EnquiryViewer | null;
  loginHref: string;
}) {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="flex flex-col gap-4 rounded-card bg-surface p-6 shadow-neu-raised-sm">
        <h2 className="text-lg font-semibold">Contact details</h2>
        <ContactSupplier
          companySlug={company.slug}
          contact={company.contact}
          signedIn={Boolean(viewer)}
          loginHref={loginHref}
        />
        <p className="text-sm text-muted">
          Prefer to write? Send your requirement and {company.name} replies in Messages.
        </p>
        <EnquiryButton
          target={{ companySlug: company.slug, subject: company.name, companyName: company.name }}
          viewer={viewer}
          label="Send enquiry"
          size="md"
          requirementHref={requirementHref({ category: company.categories[0]?.slug })}
        />
      </div>
      <div className="flex flex-col gap-2 rounded-card p-6 shadow-neu-inset">
        <h2 className="text-lg font-semibold">Address</h2>
        <address className="not-italic leading-relaxed text-teal">
          {company.address ? (
            <>
              {company.address}
              <br />
            </>
          ) : null}
          {company.city}, {company.state}
          {company.pincode ? ` – ${company.pincode}` : ''}
          <br />
          {company.country}
        </address>
      </div>
    </div>
  );
}

export default async function CompanyPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = await searchParams;
  const [company, user, flipbook] = await Promise.all([
    getCompany(slug),
    getCurrentUser(),
    // A flipbook is optional: a failure here must never break the profile.
    getPublicFlipbook(slug).catch(() => null),
  ]);
  if (!company) notFound();
  const viewer = enquiryViewer(user);

  const tabParam = one(query.tab);
  const tab: TabId = TABS.some((t) => t.id === tabParam) ? (tabParam as TabId) : 'products';
  const pageNumber = Math.min(100, Math.max(1, Number(one(query.page)) || 1));
  const category = company.categories.some((c) => c.slug === one(query.category))
    ? one(query.category)
    : undefined;
  const base = `/company/${company.slug}`;
  const href = (next: { tab?: TabId; category?: string; page?: number }) => {
    const params = new URLSearchParams();
    if (next.tab && next.tab !== 'products') params.set('tab', next.tab);
    if (next.category) params.set('category', next.category);
    if (next.page && next.page > 1) params.set('page', String(next.page));
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  };

  const [products, reviews] = await Promise.all([
    tab === 'products'
      ? getCompanyProducts(company.slug, { category, page: pageNumber, limit: 24 })
      : null,
    tab === 'reviews' ? getCompanyReviews(company.slug, pageNumber) : null,
  ]);
  const years = yearsSince(company.yearEstablished);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <ViewBeacon path={`/companies/${company.slug}/views`} />
      <Breadcrumbs
        items={[
          { name: 'Suppliers', path: '/search?type=companies' },
          { name: company.name, path: base },
        ]}
      />

      <header className="mt-5 overflow-hidden rounded-card bg-surface shadow-neu-raised">
        <div className="relative h-32 bg-navy sm:h-48">
          {company.banner ? (
            <Image
              src={company.banner.full}
              alt=""
              fill
              unoptimized
              priority
              sizes="100vw"
              className="object-cover opacity-80"
            />
          ) : null}
        </div>
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:p-6">
          <span className="relative -mt-16 flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-card bg-white shadow-neu-raised sm:-mt-20">
            {company.logo ? (
              <Image
                src={company.logo.card}
                alt={`${company.name} logo`}
                fill
                unoptimized
                sizes="96px"
                className="object-contain p-2"
              />
            ) : (
              <Building2 aria-hidden="true" className="size-10 text-teal" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold leading-tight sm:text-3xl">{company.name}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-teal">
              <span className="flex items-center gap-1">
                <MapPin aria-hidden="true" className="size-4" />
                {locationText(company)}
              </span>
              <span>{BUSINESS_TYPE_LABELS[company.businessType]}</span>
              {years ? (
                <span className="flex items-center gap-1">
                  <CalendarDays aria-hidden="true" className="size-4" />
                  {years} yrs in business
                </span>
              ) : null}
              {company.rating.count > 0 ? (
                <Rating value={company.rating.average} count={company.rating.count} size="sm" />
              ) : null}
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {company.isVerified ? <Badge variant="verified" /> : null}
              {company.gstVerified ? <Badge variant="gst" /> : null}
              {company.isExporter ? <Badge variant="exporter" /> : null}
              {company.plan ? (
                <PlanBadge plan={company.plan} />
              ) : company.isPremium ? (
                <Badge variant="premium" />
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {flipbook ? (
              <Link
                href={`/flipbook/${company.slug}`}
                className={buttonClasses({ variant: 'neutral', size: 'md' })}
              >
                <BookOpen aria-hidden="true" className="size-4" />
                View flipbook
              </Link>
            ) : null}
            <SaveButton
              type="companies"
              id={company.id}
              signedIn={Boolean(user)}
              loginHref={`/login?callbackUrl=${encodeURIComponent(base)}`}
            />
            <EnquiryButton
              target={{
                companySlug: company.slug,
                subject: company.name,
                companyName: company.name,
              }}
              viewer={viewer}
              label="Contact Supplier"
              size="md"
              defaultOpen={one(query.enquire) === '1'}
              requirementHref={requirementHref({ category: company.categories[0]?.slug })}
            />
          </div>
        </div>
        <nav aria-label="Company sections" className="border-t border-shadow-dark px-3">
          <ul className="flex gap-1 overflow-x-auto">
            {TABS.map((t) => (
              <li key={t.id}>
                <Link
                  href={href({ tab: t.id })}
                  aria-current={t.id === tab ? 'page' : undefined}
                  className={cn(
                    'block whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium',
                    t.id === tab
                      ? 'border-brand-strong text-navy'
                      : 'border-transparent text-teal hover:text-navy',
                  )}
                >
                  {t.label}
                  {t.id === 'products'
                    ? ` (${company.productCount})`
                    : t.id === 'reviews'
                      ? ` (${company.rating.count})`
                      : ''}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <div className="mt-8">
        {tab === 'products' && products ? (
          <>
            {company.categories.length > 1 ? (
              <nav aria-label="Filter products by category" className="mb-5">
                <ul className="flex flex-wrap gap-2">
                  {[
                    { slug: undefined, name: 'All', count: company.productCount },
                    ...company.categories,
                  ].map((c) => (
                    <li key={c.slug ?? 'all'}>
                      <Link
                        href={href({ category: c.slug })}
                        aria-current={c.slug === category ? 'true' : undefined}
                        className={cn(
                          'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm transition-shadow',
                          c.slug === category
                            ? 'bg-surface font-semibold text-brand-strong shadow-neu-inset'
                            : 'bg-surface text-navy shadow-neu-raised-sm hover:shadow-neu-raised',
                        )}
                      >
                        {c.name}
                        <span className="text-muted">{c.count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
            {products.data.length > 0 ? (
              <ProductGrid products={products.data} priorityCount={4} />
            ) : (
              <EmptyState
                title="No products listed yet"
                description="This supplier has not published products in this category."
              />
            )}
            <PageLinks
              page={products.meta.page}
              pageCount={products.meta.pageCount}
              hrefFor={(page) => href({ category, page })}
            />
          </>
        ) : null}

        {tab === 'about' ? <AboutTab company={company} /> : null}

        {tab === 'reviews' && reviews ? (
          reviews.data.length > 0 ? (
            <>
              <ul className="rounded-card bg-surface px-5 shadow-neu-raised-sm">
                {reviews.data.map((review) => (
                  <ReviewItem key={review.id} review={review} />
                ))}
              </ul>
              <PageLinks
                page={reviews.meta.page}
                pageCount={reviews.meta.pageCount}
                hrefFor={(page) => href({ tab: 'reviews', page })}
              />
            </>
          ) : (
            <EmptyState
              title="No reviews yet"
              description="Reviews written on this supplier's products appear here."
            />
          )
        ) : null}

        {tab === 'contact' ? (
          <ContactTab
            company={company}
            viewer={viewer}
            loginHref={`/login?callbackUrl=${encodeURIComponent(href({ tab: 'contact' }))}`}
          />
        ) : null}
      </div>

      <JsonLd data={organizationJsonLd(company)} />
    </div>
  );
}
