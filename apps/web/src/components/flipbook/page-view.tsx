import {
  FLIPBOOK_THEMES,
  type FlipbookConfig,
  type FlipbookProduct,
  type RenderedPage,
} from '@digimart/shared';
import Image from 'next/image';
import type { CSSProperties } from 'react';

export interface BookCompany {
  name: string;
  slug: string;
  logo: string | null;
  city: string | null;
  state: string | null;
}

/** Resizes a Cloudinary image on delivery; other URLs are returned unchanged. */
export function fit(url: string, width: number): string {
  const marker = '/image/upload/';
  const index = url.indexOf(marker);
  if (!url.startsWith('https://res.cloudinary.com/') || index === -1) return url;
  return `${url.slice(0, index + marker.length)}c_limit,w_${width},f_auto,q_auto/${url.slice(index + marker.length)}`;
}

/** Colour variables for a theme; every page reads them, so a theme change restyles the book. */
export function themeStyle(theme: FlipbookConfig['theme']): CSSProperties {
  const t = FLIPBOOK_THEMES[theme];
  return {
    '--fb-paper': t.paper,
    '--fb-ink': t.ink,
    '--fb-cover': t.cover,
    '--fb-accent': t.accent,
  } as CSSProperties;
}

interface PageViewProps {
  page: RenderedPage;
  config: FlipbookConfig;
  company: BookCompany;
  products: Map<string, FlipbookProduct>;
  /** 1-based number shown in the footer; omitted for covers and blank pages. */
  number?: number;
}

const wrap: CSSProperties = {
  containerType: 'inline-size',
  background: 'var(--fb-paper)',
  color: 'var(--fb-ink)',
};

/**
 * One page. Sizes are in `cqw` (a percentage of the page's own width), so a page looks the same
 * on a phone and on a large screen.
 */
export function PageView({ page, config, company, products, number }: PageViewProps) {
  const where = [company.city, company.state].filter(Boolean).join(', ');

  if (page.type === 'cover') {
    const image = page.image?.url;
    const style = config.coverStyle;
    return (
      <div
        className="relative flex h-full w-full flex-col justify-end overflow-hidden"
        style={{ ...wrap, background: 'var(--fb-cover)', color: '#fff' }}
      >
        {image && style !== 'plain' ? (
          <div
            className={
              style === 'split' ? 'absolute inset-x-0 bottom-0 h-[55%]' : 'absolute inset-0'
            }
          >
            <Image
              src={fit(image, 1000)}
              alt=""
              fill
              sizes="50vw"
              unoptimized
              className="object-cover"
              priority
            />
            {style === 'image' ? (
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/10" />
            ) : null}
          </div>
        ) : null}
        <div
          className={`flex flex-col ${style === 'split' ? 'absolute inset-x-0 top-0 h-[45%] justify-center' : 'relative p-[9cqw]'}`}
          style={style === 'split' ? { padding: '9cqw' } : undefined}
        >
          {company.logo ? (
            <span className="mb-[3cqw] inline-flex w-fit rounded-[2cqw] bg-white p-[1.6cqw]">
              <Image
                src={fit(company.logo, 200)}
                alt=""
                width={96}
                height={96}
                unoptimized
                className="h-[9cqw] w-auto"
              />
            </span>
          ) : null}
          <h2 className="font-heading font-bold leading-tight" style={{ fontSize: '9cqw' }}>
            {page.title}
          </h2>
          {page.subtitle ? (
            <p className="mt-[2cqw] opacity-90" style={{ fontSize: '4cqw' }}>
              {page.subtitle}
            </p>
          ) : null}
          <span
            className="mt-[3cqw] block h-[0.9cqw] w-[14cqw]"
            style={{ background: 'var(--fb-accent)' }}
          />
        </div>
      </div>
    );
  }

  if (page.type === 'image') {
    return (
      <div className="relative h-full w-full overflow-hidden" style={wrap}>
        <Image
          src={fit(page.image.url, 1100)}
          alt={page.caption ?? ''}
          fill
          sizes="50vw"
          unoptimized
          className="object-contain"
        />
        {page.caption ? (
          <p
            className="absolute inset-x-0 bottom-0 bg-black/55 px-[5cqw] py-[2.4cqw] text-white"
            style={{ fontSize: '3.4cqw' }}
          >
            {page.caption}
          </p>
        ) : null}
        <Footer number={number} />
      </div>
    );
  }

  if (page.type === 'text') {
    return (
      <div
        className="relative flex h-full w-full flex-col overflow-hidden"
        style={{ ...wrap, padding: '9cqw 8cqw' }}
      >
        <h3 className="font-heading font-semibold leading-tight" style={{ fontSize: '6.4cqw' }}>
          {page.heading}
        </h3>
        <span
          className="my-[3cqw] block h-[0.8cqw] w-[12cqw]"
          style={{ background: 'var(--fb-accent)' }}
        />
        <p
          className="whitespace-pre-line leading-relaxed opacity-90"
          style={{ fontSize: '3.6cqw' }}
        >
          {page.body}
        </p>
        <Footer number={number} />
      </div>
    );
  }

  if (page.type === 'products') {
    const items = page.productIds
      .map((id) => products.get(id))
      .filter((p): p is FlipbookProduct => Boolean(p));
    const columns = items.length === 1 ? 1 : 2;
    const rows = Math.max(1, Math.ceil(items.length / columns));
    return (
      <div
        className="relative flex h-full w-full flex-col overflow-hidden"
        style={{ ...wrap, padding: '7cqw 6cqw' }}
      >
        {page.heading ? (
          <h3
            className="mb-[3cqw] font-heading font-semibold leading-tight"
            style={{ fontSize: '5.4cqw' }}
          >
            {page.heading}
          </h3>
        ) : null}
        <ul
          className="grid min-h-0 flex-1 gap-[3cqw]"
          style={{
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
          }}
        >
          {items.map((p) => (
            <li key={p.id} className="min-h-0">
              <a
                href={`/product/${p.slug}`}
                target="_blank"
                rel="noopener"
                className="flex h-full flex-col overflow-hidden rounded-[2.4cqw] bg-white shadow-[0_0.6cqw_2cqw_rgba(0,0,0,0.12)]"
              >
                <span className="relative block min-h-0 flex-1 bg-white">
                  {p.image ? (
                    <Image
                      src={fit(p.image, 600)}
                      alt={p.name}
                      fill
                      sizes="25vw"
                      unoptimized
                      className="object-contain p-[1.5cqw]"
                    />
                  ) : null}
                </span>
                <span className="block px-[2.4cqw] pb-[2.4cqw] pt-[1.2cqw]">
                  <span
                    className="line-clamp-2 block font-semibold leading-snug"
                    style={{ fontSize: '3.3cqw' }}
                  >
                    {p.name}
                  </span>
                  <span
                    className="mt-[0.6cqw] block opacity-80"
                    style={{ fontSize: '2.9cqw', color: 'var(--fb-accent)' }}
                  >
                    {p.priceLabel ?? 'Ask for price'}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
        <Footer number={number} />
      </div>
    );
  }

  if (page.type === 'contact') {
    return (
      <div
        className="relative flex h-full w-full flex-col justify-center overflow-hidden"
        style={{ ...wrap, padding: '9cqw 8cqw' }}
      >
        <h3 className="font-heading font-semibold leading-tight" style={{ fontSize: '6.4cqw' }}>
          {page.heading}
        </h3>
        <span
          className="my-[3cqw] block h-[0.8cqw] w-[12cqw]"
          style={{ background: 'var(--fb-accent)' }}
        />
        <p className="font-semibold" style={{ fontSize: '4.4cqw' }}>
          {company.name}
        </p>
        {where ? (
          <p className="opacity-80" style={{ fontSize: '3.4cqw' }}>
            {where}
          </p>
        ) : null}
        {page.note ? (
          <p className="mt-[3cqw] opacity-90" style={{ fontSize: '3.4cqw' }}>
            {page.note}
          </p>
        ) : null}
        <a
          href={`/company/${company.slug}`}
          target="_blank"
          rel="noopener"
          className="mt-[5cqw] inline-flex w-fit rounded-[2cqw] px-[5cqw] py-[2.6cqw] font-semibold text-white"
          style={{ fontSize: '3.6cqw', background: 'var(--fb-accent)' }}
        >
          Enquire on Digimart 360
        </a>
        <Footer number={number} />
      </div>
    );
  }

  // blank back cover
  return (
    <div
      className="flex h-full w-full items-end justify-center overflow-hidden"
      style={{ ...wrap, background: 'var(--fb-cover)', color: '#fff' }}
    >
      <p className="pb-[6cqw] opacity-80" style={{ fontSize: '3.2cqw' }}>
        {company.name} · digimart360.in
      </p>
    </div>
  );
}

function Footer({ number }: { number?: number }) {
  if (!number) return null;
  return (
    <span
      className="absolute bottom-[3cqw] left-0 right-0 text-center opacity-60"
      style={{ fontSize: '2.4cqw' }}
    >
      {number}
    </span>
  );
}
