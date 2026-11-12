import type { Metadata } from 'next';
import { CredentialList, FactsTable, Paragraphs, credentials } from '@/components/sites/blocks';
import { getTemplate } from '@/components/sites/registry';
import { liveSite } from '@/lib/sites/data';

interface Props {
  params: Promise<{ host: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await liveSite((await params).host);
  if (!site) return {};
  return {
    title: 'About us',
    description:
      site.profile.about?.replace(/\s+/g, ' ').slice(0, 160) ??
      `About ${site.profile.name}, ${site.profile.city}, ${site.profile.state}.`,
    alternates: { canonical: '/about' },
  };
}

/** The company story, facts and credentials, all from the marketplace profile. */
export default async function SiteAboutPage({ params }: Props) {
  const site = await liveSite((await params).host);
  if (!site) return null;
  const t = getTemplate(site.template, site.version);
  return (
    <div className={t.section}>
      <t.Heading as="h1" title={`About ${site.profile.name}`} subtitle={site.theme.tagline} />
      <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
        <div>
          {site.profile.about ? (
            <Paragraphs text={site.profile.about} />
          ) : (
            <p className="text-teal">
              {site.profile.name} is based in {site.profile.city}, {site.profile.state}.
            </p>
          )}
        </div>
        <section aria-labelledby="facts" className={t.panel}>
          <h2 id="facts" className="mb-3 font-heading text-lg font-semibold">
            Company facts
          </h2>
          <FactsTable site={site} />
        </section>
      </div>
      {credentials(site).length ? (
        <section aria-labelledby="credentials" className="mt-12">
          <h2 id="credentials" className="mb-5 font-heading text-xl font-semibold">
            Certifications and credentials
          </h2>
          <CredentialList site={site} />
        </section>
      ) : null}
    </div>
  );
}
