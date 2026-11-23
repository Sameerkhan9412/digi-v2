import { APP_NAME } from '@digimart/shared';
import { Clock, Mail, MapPin, Phone, UserRound } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ContactCard, CtaBand, PageHero, Section, Steps } from '@/components/static/blocks';
import { COMPANY, GRIEVANCE_UPDATED } from '@/lib/company-info';

export const metadata: Metadata = {
  title: 'Grievance Officer',
  description: `How to raise a complaint with ${APP_NAME}. Contact details of the Grievance Officer, what to include and how fast we respond.`,
  alternates: { canonical: '/grievance' },
};

const officer = COMPANY.grievanceOfficer;

export default function GrievancePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-6">
      <PageHero
        crumbs={[{ name: 'Grievance Officer', path: '/grievance' }]}
        eyebrow="Complaints"
        title="Grievance Officer"
        lead={`In line with the Information Technology Act, 2000 and its rules, and the Consumer Protection (E-Commerce) Rules, 2020, this is where you raise a complaint about ${APP_NAME}.`}
        note={`Last updated ${GRIEVANCE_UPDATED}`}
      />

      <Section
        id="officer"
        title="Contact the Grievance Officer"
        intro="Write to us by email. Please do not send payment details or passwords."
      >
        <ul className="grid gap-4 sm:grid-cols-2">
          <ContactCard
            icon={UserRound}
            label={officer.designation}
            value={officer.name}
            hint={COMPANY.legalName}
          />
          <ContactCard
            icon={Mail}
            label="Email"
            value={COMPANY.grievanceEmail}
            href={`mailto:${COMPANY.grievanceEmail}`}
            hint="Put “Grievance” in the subject line"
          />
          <ContactCard
            icon={Phone}
            label="Phone"
            value={COMPANY.phone}
            href={`tel:${COMPANY.phone.replace(/\s+/g, '')}`}
          />
          <ContactCard icon={Clock} label="Available" value={COMPANY.hours} />
          <ContactCard icon={MapPin} label="Address for correspondence" value={COMPANY.address} />
        </ul>
      </Section>

      <Section
        id="time"
        title="How fast we respond"
        intro="We acknowledge every complaint within 24 hours and resolve it within 15 days."
      >
        <Steps
          items={[
            {
              title: 'Acknowledged within 24 hours',
              text: 'You get a reply with a reference number so you can follow up.',
            },
            {
              title: 'Looked into',
              text: 'We review the content or conduct, may ask you for more detail, and may contact the other party.',
            },
            {
              title: 'Resolved within 15 days',
              text: 'We tell you what we decided and what action we took, such as removing a listing or blocking an account.',
            },
          ]}
        />
      </Section>

      <Section id="include" title="What to include in your complaint">
        <div className="rounded-card bg-surface p-6 shadow-neu-raised-sm">
          <ul className="list-disc space-y-2 pl-6 text-teal">
            <li>Your name, and the email you use on {APP_NAME}.</li>
            <li>
              A link to the product, company, requirement or message you are complaining about.
            </li>
            <li>What is wrong and why. Add screenshots or documents if you have them.</li>
            <li>
              If it is about someone using your trademark, copyright or personal data, say what
              right you hold.
            </li>
            <li>What outcome you are asking for.</li>
          </ul>
        </div>
      </Section>

      <Section id="kinds" title="What you can complain about">
        <ul className="grid gap-4 sm:grid-cols-2">
          {[
            [
              'Listings and content',
              'False, misleading, illegal, offensive or infringing listings, photos, reviews or messages.',
            ],
            [
              'Seller or buyer conduct',
              'Fraud, fake enquiries, abuse, or being contacted after you asked not to be.',
            ],
            [
              'Your data',
              'A concern about how your personal data is used, or a request to correct or delete it.',
            ],
            [
              'Payments and plans',
              'A wrong or duplicate charge for a plan, lead credits or a featured listing.',
            ],
          ].map(([title, text]) => (
            <li key={title} className="rounded-card bg-surface p-5 shadow-neu-raised-sm">
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-teal">{text}</p>
            </li>
          ))}
        </ul>
      </Section>

      <p className="mt-8 text-sm text-muted">
        For general questions that are not complaints, use the{' '}
        <Link href="/contact" className="font-medium text-brand-strong hover:underline">
          Contact us
        </Link>{' '}
        page. Our{' '}
        <Link href="/terms" className="font-medium text-brand-strong hover:underline">
          Terms of Use
        </Link>{' '}
        explain what is and is not allowed on the Platform.
      </p>

      <CtaBand
        title="Not sure where to start?"
        text="The help centre answers common questions about enquiries, quotations and accounts."
        actions={[
          { label: 'Open the help centre', href: '/help', variant: 'primary' },
          { label: 'Contact support', href: '/contact', variant: 'neutral' },
        ]}
      />
    </div>
  );
}
