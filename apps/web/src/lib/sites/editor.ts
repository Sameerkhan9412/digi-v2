import { SITE_SECTIONS, type SiteSection, type UpdateSiteInput } from '@digimart/shared';
import type { SellerSite } from '../seller';

/* Pure helpers for the "My Website" editor (ADR-0018): kept apart from the UI so they are tested. */

export type ThemeDraft = SellerSite['theme'];

export const SECTION_LABELS: Record<SiteSection, string> = {
  hero: 'Hero banners',
  about: 'About us',
  featured: 'Featured products',
  categories: 'Product categories',
  certificates: 'Certifications and credentials',
  contact: 'Contact call-to-action',
};

const blank = (value: string | undefined | null) => (value?.trim() ? value.trim() : undefined);

/** Drops keys whose value is blank, so empty inputs mean "not set" rather than "". */
function compact<T extends Record<string, string | undefined>>(values: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(values).flatMap(([key, value]) => {
      const text = blank(value);
      return text ? [[key, text]] : [];
    }),
  ) as Partial<T>;
}

/** The PATCH body for a draft: the whole theme, with blank optional text removed or cleared. */
export function toUpdate(draft: ThemeDraft, subdomain: string | null): UpdateSiteInput {
  return {
    template: draft.template,
    version: draft.version,
    colors: draft.colors,
    heroBanners: draft.heroBanners.map((banner) => ({
      image: banner.image,
      headline: banner.headline.trim(),
      ...compact({
        subtitle: banner.subtitle,
        ctaLabel: banner.ctaLabel,
        ctaHref: banner.ctaHref,
      }),
    })),
    tagline: blank(draft.tagline) ?? null,
    sections: draft.sections,
    gallery: draft.gallery,
    galleryImages: draft.galleryImages.map((item) => ({
      image: item.image,
      ...compact({ caption: item.caption }),
    })),
    certificates: draft.certificates.map((item) => ({
      name: item.name.trim(),
      ...compact({ issuer: item.issuer, image: item.image }),
    })),
    contact: draft.contact,
    social: compact(draft.social),
    seo: compact(draft.seo),
    gaId: blank(draft.gaId)?.toUpperCase() ?? null,
    ...(subdomain ? { subdomain } : {}),
  };
}

/** Whether two drafts would save the same thing. */
export function sameDraft(a: ThemeDraft, b: ThemeDraft): boolean {
  return JSON.stringify(toUpdate(a, null)) === JSON.stringify(toUpdate(b, null));
}

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (to < 0 || to >= items.length || from === to) return [...items];
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

/** Visible sections in the seller's order, then the hidden ones in default order. */
export function sectionRows(visible: readonly SiteSection[]) {
  const shown = visible.map((key) => ({ key, visible: true }));
  const hidden = SITE_SECTIONS.filter((key) => !visible.includes(key)).map((key) => ({
    key,
    visible: false,
  }));
  return [...shown, ...hidden];
}

/** Shows or hides a section; a section shown again goes to the end. */
export function toggleSection(
  visible: readonly SiteSection[],
  key: SiteSection,
  show: boolean,
): SiteSection[] {
  const rest = visible.filter((k) => k !== key);
  return show ? [...rest, key] : rest;
}

/** Server error paths ("heroBanners.0.image") as form messages; image problems read plainly. */
export function friendlyError(path: string, message: string): string {
  return path.endsWith('.image') ? 'Upload an image.' : message;
}
