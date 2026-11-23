import { APP_NAME } from '@digimart/shared';
import { buttonClasses } from '@digimart/ui';
import { Code2, HeartHandshake, LineChart, Megaphone, Rocket, Scale, Users } from 'lucide-react';
import type { Metadata } from 'next';
import { CtaBand, FeatureGrid, PageHero, Section, Steps } from '@/components/static/blocks';
import { COMPANY } from '@/lib/company-info';

export const metadata: Metadata = {
  title: 'Careers',
  description: `Work with ${APP_NAME}: the teams we are building and how to reach our hiring team.`,
  alternates: { canonical: '/careers' },
};

const TEAMS = [
  {
    icon: Code2,
    title: 'Engineering',
    text: 'TypeScript, NestJS, Next.js and PostgreSQL. Small team, clean code, real ownership of what ships.',
  },
  {
    icon: Rocket,
    title: 'Product and design',
    text: 'Turn messy trade workflows into clear, fast, accessible screens that work on a phone.',
  },
  {
    icon: Users,
    title: 'Seller success',
    text: 'Help manufacturers and exporters get their first enquiry, first quote and first order.',
  },
  {
    icon: Megaphone,
    title: 'Growth and marketing',
    text: 'Bring buyers and sellers in across Indian cities, in English and Hindi.',
  },
  {
    icon: Scale,
    title: 'Trust and operations',
    text: 'Verification, moderation and support: keep the marketplace safe and the response times short.',
  },
  {
    icon: LineChart,
    title: 'Data',
    text: 'Search quality, lead matching and seller analytics that turn activity into better decisions.',
  },
];

const VALUES = [
  {
    icon: HeartHandshake,
    title: 'Sellers and buyers first',
    text: 'Every decision starts with the person trying to do business, not with our org chart.',
  },
  {
    icon: Rocket,
    title: 'Ship, then improve',
    text: 'Small releases, measured results and honest write-ups when something does not work.',
  },
  {
    icon: Users,
    title: 'Own it end to end',
    text: 'You build it, test it, release it and watch it run. Decisions are written down so anyone can follow them.',
  },
];

export default function CareersPage() {
  const mail = `mailto:${COMPANY.careersEmail}?subject=${encodeURIComponent('Application: ')}`;
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-6">
      <PageHero
        crumbs={[{ name: 'Careers', path: '/careers' }]}
        eyebrow="Careers"
        title={`Build the gateway to global trade with ${APP_NAME}`}
        lead="We are building a marketplace for Indian manufacturers, exporters and suppliers. If you care about trade, product and engineering, we would like to hear from you."
        note="We have no specific roles open this week, but we read every application."
      />

      <Section
        id="teams"
        title="Where you could work"
        intro="The teams we are building. Tell us which one fits you."
      >
        <FeatureGrid items={TEAMS} />
      </Section>

      <Section id="values" title="How we work">
        <FeatureGrid items={VALUES} />
      </Section>

      <Section id="apply" title="How to apply">
        <Steps
          items={[
            {
              title: 'Email us',
              text: `Write to ${COMPANY.careersEmail} with the team you are interested in.`,
            },
            {
              title: 'Tell us your work',
              text: 'Share a CV, a link to something you built or wrote, and a few lines on why this problem.',
            },
            {
              title: 'We reply',
              text: 'A real person reads it and answers, usually within a week.',
            },
          ]}
        />
        <a
          href={mail}
          className={buttonClasses({ variant: 'accent', size: 'lg', className: 'mt-6' })}
        >
          Email {COMPANY.careersEmail}
        </a>
      </Section>

      <CtaBand
        title="Not looking for a job?"
        text="Sell on Digimart 360 or post a requirement and see the product first."
        actions={[
          { label: 'Sell on Digimart 360', href: '/sell' },
          { label: 'About us', href: '/about', variant: 'neutral' },
        ]}
      />
    </div>
  );
}
