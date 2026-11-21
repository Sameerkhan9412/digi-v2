import { APP_NAME, APP_TAGLINE } from '@digimart/shared';
import type { Metadata } from 'next';
import { HeroSlider } from '@/components/home/hero-slider';
import {
  ActionStrip,
  BrandsStrip,
  BrowseCategories,
  ExploreCities,
  FeaturedProducts,
  HowItWorks,
  LatestBuyLeads,
  PromoBanners,
  Testimonials,
  TopExporters,
  TrendingCategories,
  TrustStats,
} from '@/components/home/sections';
import { JsonLd } from '@/components/seo/json-ld';
import { getCurrentUser } from '@/lib/auth/session';
import { getHome } from '@/lib/catalog';
import { websiteJsonLd } from '@/lib/seo';

export function generateMetadata(): Metadata {
  return {
    title: {
      absolute: `${APP_NAME} – B2B Marketplace for Indian Manufacturers, Suppliers & Exporters`,
    },
    description: `${APP_TAGLINE}. Find verified manufacturers, wholesalers and exporters across India, compare prices and get quotes for your requirements.`,
    alternates: { canonical: '/' },
  };
}

/** Homepage: every section from the brief, in order, fed by one GET /home call. */
export default async function HomePage() {
  const [home, user] = await Promise.all([getHome(), getCurrentUser()]);
  return (
    <>
      <h1 className="sr-only">
        {APP_NAME}: {APP_TAGLINE}
      </h1>

      {/* 1 hero slider, full width */}
      <HeroSlider banners={home.banners} />

      {/* 2 action strip: the requirement form and Start Selling, below the banner */}
      <div className="mx-auto mt-6 max-w-7xl px-4 lg:px-6">
        <ActionStrip
          viewer={user ? { name: user.name, email: user.email, phone: user.phone } : null}
        />
      </div>

      <TrustStats stats={home.stats} />
      <TrendingCategories categories={home.trendingCategories} />
      <BrowseCategories categories={home.browseCategories} />
      <FeaturedProducts products={home.featuredProducts} />
      <LatestBuyLeads leads={home.latestBuyLeads} />
      <TopExporters companies={home.topExporters} />
      <BrandsStrip brands={home.brands} />
      <HowItWorks />
      <ExploreCities cities={home.topCities} />
      <Testimonials testimonials={home.testimonials} />
      <PromoBanners />

      <JsonLd data={websiteJsonLd()} />
    </>
  );
}
