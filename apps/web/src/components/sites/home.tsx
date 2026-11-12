import type { SiteSection } from '@digimart/shared';
import { buttonClasses } from '@digimart/ui';
import { ArrowRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { CredentialList, FactsTable, Paragraphs, credentials } from './blocks';
import { getTemplate } from './registry';
import type { SiteContent } from '@/lib/sites/data';

/** The home page body: the theme's sections in the seller's chosen order. */
export function SiteHome({ site }: { site: SiteContent }) {
  const t = getTemplate(site.template, site.version);
  const { Heading, ProductCard, Categories, ContactCta, Hero, HomeExtras } = t;
  const certificates = site.theme.certificates.filter((c) => c.image);

  const sections: Record<SiteSection, ReactNode> = {
    hero: (
      <>
        <Hero site={site} />
        {HomeExtras ? <HomeExtras site={site} /> : null}
      </>
    ),
    about: site.profile.about ? (
      <section aria-labelledby="home-about" className={t.section}>
        <div className="grid gap-8 lg:grid-cols-[3fr_2fr]">
          <div>
            <div id="home-about">
              <Heading title={`About ${site.profile.name}`} />
            </div>
            <Paragraphs text={site.profile.about} limit={2} />
            <Link
              href="/about"
              className="mt-5 inline-flex items-center gap-1 font-semibold text-brand-strong hover:underline"
            >
              More about us <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
          <div className={t.panel}>
            <FactsTable site={site} />
          </div>
        </div>
      </section>
    ) : null,
    featured: site.featured.length ? (
      <section aria-labelledby="home-featured" className={t.section}>
        <div id="home-featured">
          <Heading
            title="Featured products"
            subtitle={`${site.productCount} products and services`}
            action={
              <Link href="/products" className={buttonClasses({ variant: 'neutral', size: 'sm' })}>
                View all products
              </Link>
            }
          />
        </div>
        <ul className={t.productGrid}>
          {site.featured.map((product) => (
            <li key={product.id} className="flex">
              <div className="w-full">
                <ProductCard product={product} />
              </div>
            </li>
          ))}
        </ul>
      </section>
    ) : null,
    categories:
      site.categories.length > 1 ? (
        <section aria-labelledby="home-categories" className={t.section}>
          <div id="home-categories">
            <Heading title="Product categories" />
          </div>
          <Categories categories={site.categories} />
        </section>
      ) : null,
    certificates: credentials(site).length ? (
      <section aria-labelledby="home-credentials" className={t.section}>
        <div id="home-credentials">
          <Heading title="Certifications and credentials" subtitle="Why buyers trust us" />
        </div>
        <div className={t.panel}>
          <CredentialList site={site} />
          {certificates.length ? (
            <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {certificates.map((c) => (
                <li
                  key={c.name}
                  className="relative aspect-[3/4] overflow-hidden rounded-control bg-white"
                >
                  <Image
                    src={c.image!}
                    alt={`${c.name} certificate`}
                    fill
                    sizes="25vw"
                    className="object-contain"
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>
    ) : null,
    contact: <ContactCta site={site} />,
  };

  return (
    <>
      {site.theme.sections.includes('hero') ? null : (
        <h1 className="sr-only">{site.profile.name}</h1>
      )}
      {site.theme.sections.map((key) => (
        <Fragment key={key}>{sections[key]}</Fragment>
      ))}
    </>
  );
}
