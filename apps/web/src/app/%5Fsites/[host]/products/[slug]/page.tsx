import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Gallery } from '@/components/catalog/product-gallery';
import { ContactList, PriceLine } from '@/components/sites/blocks';
import { SiteEnquiryForm } from '@/components/sites/enquiry-form';
import { getTemplate } from '@/components/sites/registry';
import { JsonLd } from '@/components/seo/json-ld';
import { getSiteProduct, liveSite, originOf } from '@/lib/sites/data';
import { siteBreadcrumbJsonLd, siteProductJsonLd } from '@/lib/sites/seo';

interface Props {
  params: Promise<{ host: string; slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { host, slug } = await params;
  const site = await liveSite(host);
  if (!site) return {};
  const product = await getSiteProduct(site, slug);
  if (!product) return { title: 'Product not found', robots: { index: false } };
  const description =
    product.description?.replace(/\s+/g, ' ').slice(0, 160) ??
    `${product.name} from ${site.profile.name}. Send an enquiry for the best price.`;
  return {
    title: product.name,
    description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title: product.name,
      description,
      ...(product.images[0] ? { images: [{ url: product.images[0].full }] } : {}),
    },
  };
}

/** One of the seller's products, with specifications and an enquiry form. */
export default async function SiteProductPage({ params }: Props) {
  const { host, slug } = await params;
  const site = await liveSite(host);
  if (!site) return null;
  const product = await getSiteProduct(site, slug);
  if (!product) notFound();
  const t = getTemplate(site.template, site.version);
  const origin = originOf(site);

  return (
    <div className={t.section}>
      <JsonLd data={siteProductJsonLd(product, site, origin)} />
      <JsonLd
        data={siteBreadcrumbJsonLd(origin, [
          { name: 'Home', path: '/' },
          { name: 'Products', path: '/products' },
          { name: product.category.name, path: `/products?category=${product.category.slug}` },
          { name: product.name, path: `/products/${product.slug}` },
        ])}
      />
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-teal">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:underline">
              Home
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li>
            <Link href={`/products?category=${product.category.slug}`} className="hover:underline">
              {product.category.name}
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li aria-current="page" className="font-medium text-navy">
            {product.name}
          </li>
        </ol>
      </nav>

      <div className="grid gap-10 lg:grid-cols-2">
        <Gallery images={product.images} name={product.name} />
        <div className="flex flex-col gap-5">
          <div>
            <h1 className="font-heading text-3xl font-semibold leading-tight">{product.name}</h1>
            {product.brand ? <p className="mt-1 text-teal">Brand: {product.brand}</p> : null}
          </div>
          <PriceLine product={product} className="text-base" />
          {product.specs.length ? (
            <section aria-labelledby="specs">
              <h2 id="specs" className="mb-2 font-heading text-lg font-semibold">
                Specifications
              </h2>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-shadow-dark">
                  {product.specs.map((spec) => (
                    <tr key={spec.label}>
                      <th scope="row" className="w-2/5 py-2 pr-4 text-left font-normal text-teal">
                        {spec.label}
                      </th>
                      <td className="py-2 font-medium">{spec.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}
          <a href="#enquire" className="self-start font-semibold text-brand-strong hover:underline">
            Ask for the best price ↓
          </a>
        </div>
      </div>

      {product.description ? (
        <section aria-labelledby="description" className="mt-12 max-w-3xl">
          <h2 id="description" className="mb-3 font-heading text-xl font-semibold">
            Description
          </h2>
          <div className="flex flex-col gap-3 leading-relaxed">
            {product.description
              .split(/\n{2,}/)
              .filter(Boolean)
              .map((part, i) => (
                <p key={i}>{part}</p>
              ))}
          </div>
        </section>
      ) : null}

      <section
        id="enquire"
        aria-labelledby="enquire-title"
        className="mt-12 grid gap-8 lg:grid-cols-[3fr_2fr]"
      >
        <div className={t.panel}>
          <h2 id="enquire-title" className="mb-4 font-heading text-xl font-semibold">
            Get the best price
          </h2>
          <SiteEnquiryForm
            product={{ id: product.id, name: product.name }}
            defaultUnit={product.priceUnit}
          />
        </div>
        <div className={t.panel}>
          <h2 className="mb-4 font-heading text-lg font-semibold">Talk to us directly</h2>
          <ContactList site={site} />
        </div>
      </section>
    </div>
  );
}
