import { buttonClasses, cn } from '@digimart/ui';
import Image from 'next/image';
import Link from 'next/link';
import { copyright, PoweredBy, PriceLine, ProductImage, SiteLogo, SocialLinks } from '../blocks';
import { SiteMenu } from '../site-menu';
import type { SiteTemplate } from '../types';

/**
 * Modern Minimal v1: quiet and product-first. Flat header, split hero (text beside one large
 * image), centred light headings, borderless cards with big rounded photos, category chips.
 */
export const modernMinimalV1: SiteTemplate = {
  id: 'modern-minimal',
  version: 'v1',
  rootClass: 'bg-surface text-navy',
  section: 'mx-auto w-full max-w-6xl px-4 py-16 lg:px-8',
  panel: 'rounded-card bg-surface p-6 shadow-neu-inset sm:p-8',
  productGrid: 'grid grid-cols-2 gap-x-5 gap-y-10 md:grid-cols-3',

  Shell({ site, nav, children }) {
    return (
      <>
        <header className="relative border-b border-shadow-dark">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-5 lg:px-8">
            <SiteLogo site={site} />
            <SiteMenu
              nav={nav}
              linkClass="px-3 py-2 text-sm text-teal underline-offset-8 hover:text-navy aria-[current=page]:font-semibold aria-[current=page]:text-navy aria-[current=page]:underline"
            />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="outline-none">
          {children}
        </main>
        <footer className="mt-16 border-t border-shadow-dark">
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 py-12 text-center text-sm text-teal lg:px-8">
            <p className="font-heading text-base font-semibold text-navy">{site.profile.name}</p>
            <nav aria-label="Footer">
              <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2">
                {nav.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} className="hover:text-navy hover:underline">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <SocialLinks site={site} className="justify-center" />
            <p>{copyright(site)}</p>
            <PoweredBy site={site} />
          </div>
        </footer>
      </>
    );
  },

  Hero({ site }) {
    const slide = site.hero[0];
    return (
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 md:grid-cols-2 md:py-20 lg:px-8">
        <div>
          <h1 className="font-heading text-4xl font-medium leading-tight tracking-tight sm:text-5xl">
            {slide?.title ?? site.profile.name}
          </h1>
          <p className="mt-5 text-lg leading-relaxed text-teal">
            {slide?.subtitle ?? site.theme.tagline ?? `${site.profile.city}, ${site.profile.state}`}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href={slide?.ctaHref ?? '/products'}
              className={buttonClasses({ variant: 'primary' })}
            >
              {slide?.ctaLabel ?? 'Browse products'}
            </Link>
            <Link href="/contact" className={buttonClasses({ variant: 'ghost' })}>
              Contact us
            </Link>
          </div>
        </div>
        {slide ? (
          <div className="relative aspect-[4/3] overflow-hidden rounded-[2rem]">
            <Image
              src={slide.image.full}
              alt=""
              fill
              priority
              sizes="(min-width: 768px) 50vw, 100vw"
              className="object-cover"
            />
          </div>
        ) : null}
      </div>
    );
  },

  Heading({ title, subtitle, as = 'h2', action }) {
    const Tag = as;
    return (
      <div className="mb-10 flex flex-col items-center gap-2 text-center">
        <Tag
          className={cn(
            'font-heading font-medium tracking-tight',
            as === 'h1' ? 'text-4xl' : 'text-3xl',
          )}
        >
          {title}
        </Tag>
        {subtitle ? <p className="max-w-2xl text-teal">{subtitle}</p> : null}
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
    );
  },

  ProductCard({ product }) {
    return (
      <article className="group relative flex flex-col gap-3">
        <div className="relative aspect-[4/5] overflow-hidden rounded-[1.5rem] bg-white">
          <ProductImage
            product={product}
            className="transition-transform duration-300 ease-neu group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        </div>
        <div>
          {product.category ? (
            <p className="text-xs uppercase tracking-wider text-teal">{product.category.name}</p>
          ) : null}
          <h3 className="mt-1 font-medium leading-snug">
            <Link
              href={`/products/${product.slug}`}
              className="after:absolute after:inset-0 group-hover:underline"
            >
              {product.name}
            </Link>
          </h3>
          <PriceLine product={product} className="mt-1" />
        </div>
      </article>
    );
  },

  Categories({ categories, active }) {
    return (
      <ul className="flex flex-wrap justify-center gap-2">
        {categories.map((c) => (
          <li key={c.slug}>
            <Link
              href={`/products?category=${c.slug}`}
              aria-current={active === c.slug ? 'page' : undefined}
              className="inline-flex items-center gap-2 rounded-full border border-edge px-4 py-2 text-sm hover:border-navy aria-[current=page]:border-brand-strong aria-[current=page]:bg-brand-strong aria-[current=page]:text-white"
            >
              {c.name}
              <span className="text-xs opacity-80">{c.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    );
  },

  ContactCta({ site }) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h2 className="font-heading text-3xl font-medium tracking-tight">Let’s work together</h2>
        <p className="mt-3 text-lg text-teal">
          Questions, samples or bulk orders: {site.profile.name} replies to every enquiry.
        </p>
        <Link href="/contact" className={buttonClasses({ variant: 'primary', className: 'mt-8' })}>
          Get in touch
        </Link>
      </div>
    );
  },
};
