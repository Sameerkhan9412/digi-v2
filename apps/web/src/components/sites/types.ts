import type { ReactNode } from 'react';
import type { SiteContent } from '@/lib/sites/data';

/** A product as shown on cards, from site content or a company product page. */
export interface SiteCardProduct {
  id: string;
  name: string;
  slug: string;
  image: SiteContent['featured'][number]['image'];
  priceMin: number | null;
  priceMax: number | null;
  priceUnit: string | null;
  moq: number | null;
  moqUnit: string | null;
  category?: { name: string; slug: string } | null;
}

export interface NavItem {
  href: string;
  label: string;
}

/**
 * The visual parts each template (and version) provides (ADR-0017). Pages, data and behaviour
 * are shared; a template only decides how things look, so adding a template or a v2 never
 * touches routing or data.
 */
export interface SiteTemplate {
  id: string;
  version: string;
  /** Classes on the site root (typography, background). */
  rootClass: string;
  /** Header, main and footer around every page. */
  Shell: (props: { site: SiteContent; nav: NavItem[]; children: ReactNode }) => ReactNode;
  Hero: (props: { site: SiteContent }) => ReactNode;
  /** A page or section heading. `as` is h1 on page tops, h2 for home sections. */
  Heading: (props: {
    title: string;
    subtitle?: string | null;
    as?: 'h1' | 'h2';
    action?: ReactNode;
  }) => ReactNode;
  ProductCard: (props: { product: SiteCardProduct }) => ReactNode;
  /** Grid classes for product cards. */
  productGrid: string;
  Categories: (props: { categories: SiteContent['categories']; active?: string }) => ReactNode;
  /** The "get in touch" band at the end of the home page. */
  ContactCta: (props: { site: SiteContent }) => ReactNode;
  /** A boxed panel (about, contact details, forms). */
  panel: string;
  /** Section wrapper spacing. */
  section: string;
  /** Optional extra home sections right after the hero (e.g. export markets). */
  HomeExtras?: (props: { site: SiteContent }) => ReactNode;
}
