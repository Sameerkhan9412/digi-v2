import { BUSINESS_TYPE_LABELS } from '@digimart/shared';
import { Badge, PlanBadge, Rating, Table, TBody, Td, Th } from '@digimart/ui';
import { Building2, CalendarDays, MapPin, MessageCircleReply } from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { ProductGrid } from '@/components/catalog/grids';
import { ContactSupplier } from '@/components/leads/contact-supplier';
import { EnquiryButton } from '@/components/leads/enquiry-dialog';
import { SaveButton } from '@/components/leads/save-button';
import { JsonLd } from '@/components/seo/json-ld';
import { getCurrentUser } from '@/lib/auth/session';
import { getConvertedPrice } from '@/lib/currency';
import { getProduct, getProductReviews, getSimilar, type ProductDetail } from '@/lib/catalog';
import { getServerEnv } from '@/lib/env';
import { enquiryViewer, similarSuppliers } from '@/lib/enquiry';
import { locationText, moqText, priceText, requirementHref } from '@/lib/format';
import { productJsonLd } from '@/lib/seo';
import { ViewBeacon } from '@/components/catalog/view-beacon';
import { Gallery } from '@/components/catalog/product-gallery';
import { getTranslations } from 'next-intl/server';
import { ReviewForm, ReviewList } from './reviews';

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) return { title: 'Product not found' };
  const price = priceText(product);
  const description = [
    price ? `${product.name} at ${price}` : product.name,
    `from ${product.company.name}, ${product.company.city}.`,
    product.description?.slice(0, 120),
  ]
    .filter(Boolean)
    .join(' ');
  return {
    title: `${product.name}${price ? ` – ${price}` : ''}`,
    description,
    alternates: { canonical: `/product/${product.slug}` },
    openGraph: {
      type: 'website',
      title: product.name,
      description,
      images: product.images
        .slice(0, 1)
        .map((image) => ({ url: image.full, alt: image.alt ?? product.name })),
    },
  };
}

function RatingBreakdown({ rating }: { rating: ProductDetail['rating'] }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8">
      <div className="flex flex-col items-center gap-1">
        <span className="font-heading text-5xl font-semibold">
          {rating.count ? rating.average.toFixed(1) : '–'}
        </span>
        <Rating value={rating.average} />
        <span className="text-sm text-muted">
          {rating.count} {rating.count === 1 ? 'review' : 'reviews'}
        </span>
      </div>
      <ul className="flex flex-1 flex-col gap-1.5" aria-label="Rating breakdown">
        {[5, 4, 3, 2, 1].map((star) => {
          const n = rating.breakdown[star - 1] ?? 0;
          const pct = rating.count ? Math.round((n / rating.count) * 100) : 0;
          return (
            <li key={star} className="flex items-center gap-3 text-sm">
              <span className="w-10 text-teal">{star} ★</span>
              <span
                className="h-2.5 flex-1 overflow-hidden rounded-full shadow-neu-inset"
                aria-hidden="true"
              >
                <span
                  className="block h-full rounded-full bg-accent-strong"
                  style={{ width: `${pct}%` }}
                />
              </span>
              <span className="w-16 text-right text-muted">
                {n}
                <span className="sr-only"> reviews with {star} stars</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default async function ProductPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const openEnquiry = (await searchParams).enquire === '1';
  const product = await getProduct(slug);
  if (!product) notFound();

  const [similar, reviews, user] = await Promise.all([
    getSimilar(product.id),
    getProductReviews(product.id, product.slug),
    getCurrentUser(),
  ]);
  const env = getServerEnv();
  const loginHref = `/login?callbackUrl=${encodeURIComponent(`/product/${product.slug}`)}`;
  const price = priceText(product);
  const converted = (await getConvertedPrice()).of(product);
  const t = await getTranslations('Price');
  const moq = moqText(product);
  const seller = product.company;
  const enquiryTarget = {
    productId: product.id,
    subject: product.name,
    companyName: seller.name,
    defaultUnit: product.moqUnit ?? product.priceUnit,
  };
  const moreQuotes = requirementHref({ product: product.name, category: product.category.slug });
  const suppliers = similarSuppliers(similar?.similar ?? [], seller.id);
  const viewer = enquiryViewer(user);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
      <Breadcrumbs
        items={[
          ...product.breadcrumb.map((crumb) => ({
            name: crumb.name,
            path: `/category/${crumb.slug}`,
          })),
          { name: product.name, path: `/product/${product.slug}` },
        ]}
      />

      <div className="mt-5 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          {/* Gallery + key facts */}
          <div className="grid gap-8 md:grid-cols-2">
            <Gallery images={product.images} name={product.name} />
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <SaveButton
                  type="products"
                  id={product.id}
                  signedIn={Boolean(user)}
                  loginHref={loginHref}
                  className="order-last ml-auto"
                />
                {product.isService ? <Badge>Service</Badge> : null}
                {seller.isVerified ? <Badge variant="verified" /> : null}
                {seller.isExporter ? <Badge variant="exporter" /> : null}
              </div>
              <h1 className="text-2xl font-semibold leading-tight sm:text-3xl">{product.name}</h1>
              {product.rating.count > 0 ? (
                <a href="#reviews" className="self-start">
                  <Rating value={product.rating.average} count={product.rating.count} showValue />
                </a>
              ) : null}
              <p className="font-heading text-2xl font-semibold text-navy">
                {price ?? <span className="text-teal">{t('askForPrice')}</span>}
              </p>
              {converted ? (
                <p className="-mt-2 text-sm text-teal">{t('indicative', { amount: converted })}</p>
              ) : null}
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
                {moq ? (
                  <>
                    <dt className="text-muted">Minimum order</dt>
                    <dd className="font-medium">{moq}</dd>
                  </>
                ) : null}
                {product.brand ? (
                  <>
                    <dt className="text-muted">Brand</dt>
                    <dd className="font-medium">{product.brand}</dd>
                  </>
                ) : null}
                <dt className="text-muted">Category</dt>
                <dd>
                  <Link
                    href={`/category/${product.category.slug}`}
                    className="font-medium text-brand-strong hover:underline"
                  >
                    {product.category.name}
                  </Link>
                </dd>
                <dt className="text-muted">Supplier</dt>
                <dd>
                  <Link
                    href={`/company/${seller.slug}`}
                    className="font-medium text-brand-strong hover:underline"
                  >
                    {seller.name}
                  </Link>
                  <span className="text-muted">, {seller.city}</span>
                </dd>
              </dl>
              <div className="mt-2 flex flex-col gap-3 sm:flex-row lg:flex-col xl:flex-row">
                <div className="w-full">
                  <EnquiryButton
                    target={enquiryTarget}
                    viewer={viewer}
                    fullWidth
                    defaultOpen={openEnquiry}
                    similar={suppliers}
                    requirementHref={moreQuotes}
                  />
                </div>
                <div className="w-full">
                  <ContactSupplier
                    companySlug={seller.slug}
                    productId={product.id}
                    contact={seller.contact}
                    signedIn={Boolean(user)}
                    loginHref={loginHref}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Specifications (flat for readability) + description */}
          {product.specs.length > 0 ? (
            <section aria-labelledby="specs" className="mt-10">
              <h2 id="specs" className="text-xl font-semibold">
                Specifications
              </h2>
              <Table className="mt-4" caption={`${product.name} specifications`}>
                <TBody>
                  {product.specs.map((spec) => (
                    <tr key={spec.label}>
                      <Th scope="row" className="w-1/3 bg-shadow-dark/20 font-medium text-teal">
                        {spec.label}
                      </Th>
                      <Td>{spec.value}</Td>
                    </tr>
                  ))}
                </TBody>
              </Table>
            </section>
          ) : null}

          {product.description ? (
            <section aria-labelledby="description" className="mt-10">
              <h2 id="description" className="text-xl font-semibold">
                Product description
              </h2>
              <div className="mt-3 max-w-3xl whitespace-pre-line text-[15px] leading-relaxed">
                {product.description}
              </div>
            </section>
          ) : null}

          {/* Reviews */}
          <section id="reviews" aria-labelledby="reviews-heading" className="mt-10 scroll-mt-40">
            <h2 id="reviews-heading" className="text-xl font-semibold">
              Ratings and reviews
            </h2>
            <div className="mt-4 rounded-card bg-surface p-5 shadow-neu-raised-sm">
              <RatingBreakdown rating={product.rating} />
            </div>
            <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <div>
                {reviews && reviews.data.length > 0 ? (
                  <ReviewList
                    initial={reviews.data}
                    total={reviews.meta.total}
                    apiUrl={env.NEXT_PUBLIC_API_URL}
                    productId={product.id}
                  />
                ) : (
                  <p className="text-sm text-muted">
                    No reviews yet. Be the first to review this product.
                  </p>
                )}
              </div>
              <ReviewForm
                productId={product.id}
                slug={product.slug}
                signedIn={Boolean(user)}
                loginHref={`${loginHref}%23reviews`}
              />
            </div>
          </section>
        </div>

        {/* Seller card (sticky on desktop) */}
        <aside aria-labelledby="seller-heading" className="lg:sticky lg:top-40 lg:self-start">
          <div className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised">
            <h2 id="seller-heading" className="sr-only">
              About the seller
            </h2>
            <div className="flex items-center gap-3">
              <span className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-control bg-white shadow-neu-inset">
                {seller.logo ? (
                  <Image
                    src={seller.logo.thumb}
                    alt=""
                    fill
                    unoptimized
                    sizes="56px"
                    className="object-contain p-1"
                  />
                ) : (
                  <Building2 aria-hidden="true" className="size-6 text-teal" />
                )}
              </span>
              <div className="min-w-0">
                <p className="font-semibold leading-snug">
                  <Link href={`/company/${seller.slug}`} className="hover:text-brand-strong">
                    {seller.name}
                  </Link>
                </p>
                <p className="flex items-center gap-1 text-sm text-muted">
                  <MapPin aria-hidden="true" className="size-3.5" />
                  {locationText(seller)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {seller.isVerified ? <Badge variant="verified" /> : null}
              {seller.gstVerified ? <Badge variant="gst" /> : null}
              {seller.isExporter ? <Badge variant="exporter" /> : null}
              {seller.plan ? (
                <PlanBadge plan={seller.plan} />
              ) : seller.isPremium ? (
                <Badge variant="premium" />
              ) : null}
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-control p-3 shadow-neu-inset">
                <dt className="flex items-center gap-1 text-xs text-muted">
                  <CalendarDays aria-hidden="true" className="size-3.5" /> Member since
                </dt>
                <dd className="font-semibold">{seller.memberSince}</dd>
              </div>
              <div className="rounded-control p-3 shadow-neu-inset">
                <dt className="flex items-center gap-1 text-xs text-muted">
                  <MessageCircleReply aria-hidden="true" className="size-3.5" /> Response rate
                </dt>
                <dd className="font-semibold">
                  {seller.responseRate !== null ? `${seller.responseRate}%` : '–'}
                </dd>
              </div>
              <div className="col-span-2 rounded-control p-3 shadow-neu-inset">
                <dt className="text-xs text-muted">Business type</dt>
                <dd className="font-semibold">
                  {BUSINESS_TYPE_LABELS[seller.businessType]}
                  {seller.yearEstablished ? ` · since ${seller.yearEstablished}` : ''}
                </dd>
              </div>
            </dl>
            <ContactSupplier
              companySlug={seller.slug}
              productId={product.id}
              contact={seller.contact}
              signedIn={Boolean(user)}
              loginHref={loginHref}
              variant="primary"
            />
            <Link
              href={`/company/${seller.slug}`}
              className="text-center text-sm font-semibold text-brand-strong hover:underline"
            >
              View company profile →
            </Link>
          </div>
        </aside>
      </div>

      {similar && similar.similar.length > 0 ? (
        <section aria-labelledby="similar" className="mt-14">
          <h2 id="similar" className="mb-5 text-xl font-semibold">
            Similar products
          </h2>
          <ProductGrid products={similar.similar} />
        </section>
      ) : null}
      {similar && similar.fromSameSeller.length > 0 ? (
        <section aria-labelledby="more-from-seller" className="mt-14">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <h2 id="more-from-seller" className="text-xl font-semibold">
              More from {seller.name}
            </h2>
            <Link
              href={`/company/${seller.slug}`}
              className="text-sm font-semibold text-brand-strong hover:underline"
            >
              View all products →
            </Link>
          </div>
          <ProductGrid products={similar.fromSameSeller} />
        </section>
      ) : null}

      <JsonLd data={productJsonLd(product)} />
      <ViewBeacon path={`/products/${product.id}/views`} />
    </div>
  );
}
