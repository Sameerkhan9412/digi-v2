import { APP_NAME } from '@digimart/shared';
import {
  BadgeCheck,
  Globe2,
  Handshake,
  Languages,
  LockKeyhole,
  MessageSquare,
  Search,
  Store,
} from 'lucide-react';
import type { Metadata } from 'next';
import { CtaBand, FeatureGrid, PageHero, Section, Steps } from '@/components/static/blocks';

export const metadata: Metadata = {
  title: `About ${APP_NAME}`,
  description: `${APP_NAME} connects Indian manufacturers, exporters, wholesalers and service providers with buyers across India and the world. Our mission is to make B2B trade simple, transparent and trusted.`,
  alternates: { canonical: '/about' },
};

const OFFER = [
  {
    icon: Search,
    title: 'For buyers',
    text: 'Search products and suppliers, send enquiries, post a requirement once and compare quotations side by side.',
  },
  {
    icon: Store,
    title: 'For sellers',
    text: 'List your company and products free, receive enquiries and matching buy leads, and reply with a priced quotation.',
  },
  {
    icon: Globe2,
    title: 'Your own website',
    text: 'Turn your catalogue into a branded business website on your own domain. Enquiries land in your inbox.',
  },
];

const VALUES = [
  {
    icon: BadgeCheck,
    title: 'Trust first',
    text: 'GST-verified badges, honest reviews and clear company details, so buyers know who they are dealing with.',
  },
  {
    icon: LockKeyhole,
    title: 'Your contact is yours',
    text: 'Phone numbers and emails stay masked until a buyer is signed in. Spam is blocked before it reaches sellers.',
  },
  {
    icon: MessageSquare,
    title: 'Talk on the platform',
    text: 'Enquiries, quotations and chat live in one thread, with email alerts so nothing is missed.',
  },
  {
    icon: Languages,
    title: 'Built for India',
    text: 'Prices in rupees, GST on every quotation, and the site works in English and Hindi.',
  },
  {
    icon: Handshake,
    title: 'Fair for small sellers',
    text: 'Free to start. Plans add products, lead credits and a custom domain as a business grows.',
  },
  {
    icon: Globe2,
    title: 'Open to the world',
    text: 'Exporters are listed by destination country and category, so global buyers can find them.',
  },
];

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-6">
      <PageHero
        crumbs={[{ name: 'About us', path: '/about' }]}
        eyebrow="About us"
        title={`Making B2B trade simple, transparent and trusted`}
        lead={`${APP_NAME} connects Indian manufacturers, exporters, wholesalers and service providers with buyers in India and around the world.`}
        actions={[
          { label: 'Start selling free', href: '/sell' },
          { label: 'Post a requirement', href: '/post-requirement', variant: 'neutral' },
        ]}
      />

      <Section
        id="what-we-do"
        title="What we do"
        intro="One marketplace, built around the way Indian businesses actually trade."
      >
        <FeatureGrid items={OFFER} />
      </Section>

      <Section
        id="how"
        title="How it works"
        intro="A buyer finds a product or posts a requirement. Sellers reply. The deal moves forward on the platform."
      >
        <Steps
          items={[
            {
              title: 'Search or post',
              text: 'Find a product, or tell us what you need and where it should be delivered.',
            },
            {
              title: 'Get quotes',
              text: 'Matching sellers receive your requirement as a lead and send priced quotations.',
            },
            {
              title: 'Close the deal',
              text: 'Compare quotes, chat with the seller and confirm the order.',
            },
          ]}
        />
      </Section>

      <Section id="values" title="What we stand for">
        <FeatureGrid items={VALUES} />
      </Section>

      <CtaBand
        title="Ready to trade?"
        text="Browse suppliers as a buyer, or list your business and start receiving enquiries today."
        actions={[
          { label: 'Browse categories', href: '/categories', variant: 'primary' },
          { label: 'Sell on Digimart 360', href: '/sell' },
          { label: 'Contact us', href: '/contact', variant: 'neutral' },
        ]}
      />
    </div>
  );
}
