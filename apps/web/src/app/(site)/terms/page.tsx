import { APP_NAME } from '@digimart/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalDoc, PageHero } from '@/components/static/blocks';
import { COMPANY, TERMS_UPDATED } from '@/lib/company-info';

export const metadata: Metadata = {
  title: 'Terms of Use',
  description: `The terms that apply when you use ${APP_NAME} as a buyer, seller or visitor.`,
  alternates: { canonical: '/terms' },
};

const who = COMPANY.legalName || APP_NAME;

const SECTIONS = [
  {
    id: 'acceptance',
    title: 'Accepting these terms',
    body: (
      <>
        <p>
          These Terms of Use apply to your use of the {APP_NAME} website, seller websites hosted by
          us, and the {APP_NAME} API and apps (together, the “Platform”), which are operated by{' '}
          {who} (“we”, “us”).
        </p>
        <p>
          By creating an account or using the Platform you agree to these terms and to our{' '}
          <Link href="/privacy">Privacy Policy</Link>. If you do not agree, please do not use the
          Platform.
        </p>
      </>
    ),
  },
  {
    id: 'role',
    title: 'What the Platform is',
    body: (
      <>
        <p>
          {APP_NAME} is an online marketplace that helps buyers and sellers find each other. We are
          an intermediary. We are not a party to any contract between a buyer and a seller, and we
          do not buy, sell, inspect, store, ship or guarantee any goods or services listed.
        </p>
        <p>
          Prices, quality, delivery, payment terms and disputes are matters between the buyer and
          the seller. Please check a supplier’s details and documents before you pay or ship.
        </p>
      </>
    ),
  },
  {
    id: 'accounts',
    title: 'Accounts and eligibility',
    body: (
      <>
        <ul>
          <li>You must be at least 18 and able to enter into a binding contract in India.</li>
          <li>
            If you sign up for a business, you confirm you are authorised to bind that business.
          </li>
          <li>
            You sign in with an email code, Google or a password. Keep these secure. You are
            responsible for activity under your account.
          </li>
          <li>Give accurate information and keep it up to date.</li>
          <li>One account can act as both buyer and seller.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'sellers',
    title: 'Rules for sellers',
    body: (
      <>
        <ul>
          <li>
            Listings, prices, photos, certificates and company details must be true, current and
            yours to use.
          </li>
          <li>
            Do not list goods or services that are illegal in India, counterfeit, stolen, or that
            need a licence you do not hold.
          </li>
          <li>
            Provide valid GST and other tax details where the law requires them, and issue proper
            invoices.
          </li>
          <li>Reply to enquiries and quotations honestly. Honour a quotation while it is valid.</li>
          <li>
            Do not use buyer contact details for anything other than the enquiry they came with.
          </li>
          <li>
            The verified badge shows that we checked certain documents. It is not an endorsement of
            quality or a guarantee of performance.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'buyers',
    title: 'Rules for buyers',
    body: (
      <>
        <ul>
          <li>Post real requirements and enquiries. Do not send spam or repeated duplicates.</li>
          <li>
            Contact details you see belong to the seller. Use them only to trade with that seller.
          </li>
          <li>
            Reviews must come from real experience, be fair and avoid abuse. We may hide reviews
            that break these rules.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'plans',
    title: 'Plans, lead credits and payments',
    body: (
      <>
        <p>
          Listing is free. Paid membership plans, lead credits and featured listings are described
          on the <Link href="/pricing">Pricing</Link> page, with prices in Indian rupees and
          applicable GST.
        </p>
        <ul>
          <li>Payments are processed by our payment partner. We do not store card details.</li>
          <li>
            A plan gives access to its features for the period shown. Lead credits are used when you
            unlock a buyer’s contact details.
          </li>
          <li>
            Fees already paid are not refundable unless the law requires it or we say otherwise at
            purchase. A mistaken or duplicate charge will be corrected.
          </li>
          <li>
            We may change prices for future purchases. Changes do not affect a plan you have already
            paid for.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'content',
    title: 'Your content',
    body: (
      <>
        <p>
          You keep ownership of the text, images and documents you upload. You give us a
          non-exclusive, worldwide, royalty-free licence to host, display, resize and distribute
          them on the Platform and in related marketing, only to run and promote the service.
        </p>
        <p>
          You confirm you have the rights to what you upload, and that it does not infringe anyone
          else’s rights.
        </p>
      </>
    ),
  },
  {
    id: 'conduct',
    title: 'What you must not do',
    body: (
      <ul>
        <li>Break any law, or help someone else to.</li>
        <li>Post false, misleading, defamatory, obscene or hateful content.</li>
        <li>Impersonate a person or company, or claim a false affiliation.</li>
        <li>
          Scrape the Platform, bypass rate limits or masking of contact details, or probe for
          security weaknesses without our written permission.
        </li>
        <li>Upload malware or interfere with how the Platform works.</li>
        <li>Take payment or contact details off the Platform to avoid fees due under your plan.</li>
      </ul>
    ),
  },
  {
    id: 'ip',
    title: 'Our intellectual property',
    body: (
      <p>
        The {APP_NAME} name, logo, design system, software and the way the Platform looks and works
        belong to us or our licensors. You may use the Platform as intended, but you may not copy,
        modify or resell it, or use our brand, without our written permission.
      </p>
    ),
  },
  {
    id: 'liability',
    title: 'Disclaimers and limits on liability',
    body: (
      <>
        <p>
          The Platform is provided “as is” and “as available”. We try to keep it running and
          accurate, but we do not promise it will be uninterrupted or error free, or that any
          listing, seller or buyer is reliable.
        </p>
        <p>
          To the extent the law allows, we are not liable for indirect or consequential loss, lost
          profit or lost business, or for what buyers and sellers do or fail to do. Our total
          liability to you for any claim about the Platform is limited to the fees you paid us in
          the 12 months before the claim. Nothing here limits liability that cannot be limited by
          law.
        </p>
      </>
    ),
  },
  {
    id: 'suspension',
    title: 'Suspension and ending your account',
    body: (
      <>
        <p>
          You can stop using the Platform at any time. We may remove content, restrict features or
          suspend or close an account that breaks these terms or the law, harms other users, or puts
          the Platform at risk. Where practical we will tell you why.
        </p>
        <p>
          Sections that by their nature should continue (such as content licences, liability and
          governing law) survive after your account ends.
        </p>
      </>
    ),
  },
  {
    id: 'complaints',
    title: 'Complaints',
    body: (
      <p>
        If you have a complaint about content or conduct on the Platform, contact our Grievance
        Officer using the details on the <Link href="/grievance">Grievance Officer</Link> page.
      </p>
    ),
  },
  {
    id: 'law',
    title: 'Governing law and disputes',
    body: (
      <p>
        These terms are governed by the laws of India. Courts in India with jurisdiction over our
        registered office will have jurisdiction over disputes about these terms or the Platform,
        subject to any rights you have under consumer protection law.
      </p>
    ),
  },
  {
    id: 'changes',
    title: 'Changes to these terms',
    body: (
      <p>
        We may update these terms as the Platform or the law changes. The date at the top shows the
        latest version. If a change is significant we will tell you by email or on the Platform.
        Using the Platform after a change means you accept it.
      </p>
    ),
  },
  {
    id: 'contact',
    title: 'Contact',
    body: (
      <p>
        Questions about these terms? Write to{' '}
        <a href={`mailto:${COMPANY.supportEmail}`}>{COMPANY.supportEmail}</a> or visit the{' '}
        <Link href="/contact">Contact us</Link> page.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-6">
      <PageHero
        crumbs={[{ name: 'Terms of Use', path: '/terms' }]}
        eyebrow="Legal"
        title="Terms of Use"
        lead={`The rules for using ${APP_NAME} as a buyer, seller or visitor, in plain language.`}
        note={`Last updated ${TERMS_UPDATED}`}
      />
      <LegalDoc sections={SECTIONS} />
    </div>
  );
}
