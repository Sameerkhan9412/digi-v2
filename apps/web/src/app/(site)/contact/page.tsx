import { APP_NAME } from '@digimart/shared';
import { Clock, Mail, MapPin, Phone, ShieldAlert } from 'lucide-react';
import type { Metadata } from 'next';
import { CtaBand, ContactCard, FeatureGrid, PageHero, Section } from '@/components/static/blocks';
import { COMPANY } from '@/lib/company-info';

export const metadata: Metadata = {
  title: 'Contact us',
  description: `Reach the ${APP_NAME} support team by email or phone. We reply to buyers and sellers within one working day.`,
  alternates: { canonical: '/contact' },
};

const TOPICS = [
  {
    icon: Mail,
    title: 'Buyers',
    text: 'Questions about an enquiry, a quotation or a supplier. Include the product name or enquiry reference.',
  },
  {
    icon: Mail,
    title: 'Sellers',
    text: 'Help with your company profile, products, plans or leads. Include your company name and registered email.',
  },
  {
    icon: ShieldAlert,
    title: 'Report a problem',
    text: 'A suspicious listing, a fake enquiry or a safety concern. For formal complaints, use the Grievance Officer page.',
  },
];

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-6">
      <PageHero
        crumbs={[{ name: 'Contact us', path: '/contact' }]}
        eyebrow="Contact us"
        title="We are here to help"
        lead={`Questions about ${APP_NAME}? Write to us and a real person will reply, usually within one working day.`}
        actions={[
          { label: 'Visit the help centre', href: '/help', variant: 'neutral' },
          { label: 'Grievance Officer', href: '/grievance', variant: 'primary' },
        ]}
      />

      <Section id="reach" title="Reach us">
        <ul className="grid gap-4 sm:grid-cols-2">
          <ContactCard
            icon={Mail}
            label="Support email"
            value={COMPANY.supportEmail}
            href={`mailto:${COMPANY.supportEmail}`}
            hint="Best for questions with details or screenshots"
          />
          <ContactCard
            icon={Phone}
            label="Phone"
            value={COMPANY.phone}
            href={`tel:${COMPANY.phone.replace(/\s+/g, '')}`}
            hint={COMPANY.hours}
          />
          <ContactCard icon={Clock} label="Support hours" value={COMPANY.hours} />
          <ContactCard icon={MapPin} label="Registered office" value={COMPANY.address} />
        </ul>
      </Section>

      <Section
        id="topics"
        title="What to write to us about"
        intro="Tell us what happened, what you expected, and any product or company names. It helps us answer in one reply."
      >
        <FeatureGrid items={TOPICS} />
      </Section>

      <CtaBand
        title="Looking for a quick answer?"
        text="Most questions about enquiries, quotations, plans and payments are answered in the help centre."
        actions={[
          { label: 'Open the help centre', href: '/help', variant: 'primary' },
          { label: 'Post a requirement', href: '/post-requirement' },
        ]}
      />
    </div>
  );
}
