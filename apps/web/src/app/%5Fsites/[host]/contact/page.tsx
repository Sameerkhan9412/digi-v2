import type { Metadata } from 'next';
import { ContactList, SocialLinks } from '@/components/sites/blocks';
import { SiteEnquiryForm } from '@/components/sites/enquiry-form';
import { getTemplate } from '@/components/sites/registry';
import { liveSite } from '@/lib/sites/data';

interface Props {
  params: Promise<{ host: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await liveSite((await params).host);
  if (!site) return {};
  return {
    title: 'Contact us',
    description: `Send ${site.profile.name} an enquiry for prices, samples and bulk orders.`,
    alternates: { canonical: '/contact' },
  };
}

/** Enquiry form (lands in the seller's Digimart 360 inbox) and contact details. */
export default async function SiteContactPage({ params }: Props) {
  const site = await liveSite((await params).host);
  if (!site) return null;
  const t = getTemplate(site.template, site.version);
  return (
    <div className={t.section}>
      <t.Heading
        as="h1"
        title="Contact us"
        subtitle="Tell us what you need. We reply to every enquiry, usually within one working day."
      />
      <div className="grid gap-8 lg:grid-cols-[3fr_2fr]">
        <section aria-labelledby="form-title" className={t.panel}>
          <h2 id="form-title" className="mb-4 font-heading text-xl font-semibold">
            Send an enquiry
          </h2>
          <SiteEnquiryForm />
        </section>
        <section aria-labelledby="details-title" className={t.panel}>
          <h2 id="details-title" className="mb-4 font-heading text-xl font-semibold">
            {site.profile.name}
          </h2>
          <ContactList site={site} />
          <SocialLinks site={site} className="mt-6 text-brand-strong" />
        </section>
      </div>
    </div>
  );
}
