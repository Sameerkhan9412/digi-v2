/**
 * Phase 4 seed: seller websites (ADR-0017), one per template, plus the placeholder cases.
 * Open them locally at http://<subdomain>.localhost:3000 (browsers resolve *.localhost).
 */
import { type PrismaClient, SiteStatus } from '@prisma/client';
import { cld } from './seed-data';

const banner = (id: string) => cld(id).url;

export const SEED_SITES = [
  {
    // Platinum: no "Powered by" footer; also on a verified custom domain (canonical).
    slug: 'moradabad-brass-crafts',
    subdomain: 'moradabadbrass',
    customDomain: 'www.moradabadbrass.example',
    template: 'classic-industrial',
    status: SiteStatus.PUBLISHED,
    theme: {
      colors: { primary: '#8a5a12', accent: '#c2410c' },
      tagline: 'Hand-crafted brass from Moradabad, the Brass City of India, since 1987.',
      heroBanners: [
        {
          image: banner('samples/ecommerce/accessories-bag'),
          headline: 'Brass décor, made by hand',
          subtitle: 'Export-quality handicrafts with custom finishes and private labelling.',
          ctaLabel: 'See our products',
          ctaHref: '/products',
        },
        {
          image: banner('samples/landscapes/architecture-signs'),
          headline: 'Bulk and custom orders',
          subtitle: 'From 100 pieces, packed for export.',
          ctaLabel: 'Request a quote',
          ctaHref: '/contact',
        },
      ],
      certificates: [
        { name: 'ISO 9001:2015', issuer: 'Bureau Veritas' },
        { name: 'EPCH Member', issuer: 'Export Promotion Council for Handicrafts' },
      ],
      social: { instagram: 'https://www.instagram.com/' },
      seo: {
        title: 'Moradabad Brass Crafts | Brass handicrafts manufacturer and exporter',
        description:
          'Manufacturer and exporter of hand-crafted brass décor, lamps and gifts from Moradabad. Bulk and custom orders.',
      },
    },
  },
  {
    slug: 'kerala-spice-traders',
    subdomain: 'keralaspice',
    customDomain: null,
    template: 'export-pro',
    status: SiteStatus.PUBLISHED,
    theme: {
      colors: { primary: '#166534', accent: '#b45309' },
      tagline: 'Whole spices from the Malabar coast, cleaned, graded and shipped worldwide.',
      certificates: [
        { name: 'Spices Board of India registration', issuer: 'Spices Board' },
        { name: 'FSSAI licence', issuer: 'FSSAI' },
      ],
    },
  },
  {
    slug: 'surat-silk-mills',
    subdomain: 'suratsilk',
    customDomain: null,
    template: 'modern-minimal',
    status: SiteStatus.PUBLISHED,
    theme: {
      colors: { primary: '#7c3aed', accent: '#db2777' },
      tagline: 'Silk and art-silk sarees woven in Surat.',
      sections: ['hero', 'featured', 'categories', 'about', 'contact'],
    },
  },
  {
    // Placeholder: built but not published.
    slug: 'shree-ganesh-engineering-works',
    subdomain: 'shreeganesh',
    customDomain: null,
    template: 'classic-industrial',
    status: SiteStatus.DRAFT,
    theme: {},
  },
  {
    // Placeholder: published, but on the free plan (no paid plan running).
    slug: 'bharat-tmt-and-steel',
    subdomain: 'bharattmt',
    customDomain: null,
    template: 'classic-industrial',
    status: SiteStatus.PUBLISHED,
    theme: {},
  },
] as const;

export async function seedSites(prisma: PrismaClient): Promise<{ sites: number }> {
  let sites = 0;
  for (const site of SEED_SITES) {
    const result = await prisma.company.updateMany({
      where: { slug: site.slug },
      data: {
        subdomain: site.subdomain,
        customDomain: site.customDomain,
        domainVerifiedAt: site.customDomain ? new Date() : null,
        themeId: site.template,
        themeVersion: 'v1',
        themeConfig: site.theme,
        siteStatus: site.status,
      },
    });
    sites += result.count;
  }
  return { sites };
}
