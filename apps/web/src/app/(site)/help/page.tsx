import { buttonClasses, Card } from '@digimart/ui';
import { ChevronDown, LifeBuoy } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { Markdown } from '@/components/cms/markdown';
import { JsonLd } from '@/components/seo/json-ld';
import { type Faq, getFaqs } from '@/lib/catalog';

export const metadata: Metadata = {
  title: 'Help Centre',
  description:
    'Answers for buyers and sellers on Digimart 360: getting quotes, posting requirements, selling, verification and your account.',
  alternates: { canonical: '/help' },
};

const SECTIONS: { audience: Faq['audience']; id: string; title: string }[] = [
  { audience: 'BUYER', id: 'buyers', title: 'For buyers' },
  { audience: 'SELLER', id: 'sellers', title: 'For sellers' },
  { audience: 'GENERAL', id: 'account', title: 'Account and support' },
];

const plain = (markdown: string) => markdown.replace(/\*\*/g, '').replace(/^- /gm, '');

/** Help centre: FAQ accordions managed in the admin panel (native details: no JS needed). */
export default async function HelpPage() {
  const faqs = await getFaqs();
  const sections = SECTIONS.map((section) => ({
    ...section,
    items: faqs.filter((faq) => faq.audience === section.audience),
  })).filter((section) => section.items.length > 0);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8">
      <Breadcrumbs items={[{ name: 'Help Centre', path: '/help' }]} />
      <header>
        <h1 className="text-3xl font-semibold">How can we help?</h1>
        <p className="mt-2 text-teal">
          Quick answers for buyers and sellers. Can’t find yours? Contact us below.
        </p>
      </header>

      {sections.length > 1 ? (
        <nav aria-label="Help topics">
          <ul className="flex flex-wrap gap-2">
            {sections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`} className={buttonClasses({ size: 'sm' })}>
                  {section.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {sections.length === 0 ? (
        <p className="text-teal">Answers are on their way. Meanwhile, contact us below.</p>
      ) : (
        sections.map((section) => (
          <section key={section.id} aria-labelledby={section.id} className="flex flex-col gap-3">
            <h2 id={section.id} className="scroll-mt-40 text-xl font-semibold">
              {section.title}
            </h2>
            <div className="flex flex-col gap-3">
              {section.items.map((faq) => (
                <details
                  key={faq.id}
                  className="group rounded-card bg-surface shadow-neu-raised-sm open:shadow-neu-inset"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-card px-5 py-4 font-medium text-navy focus-visible:outline-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
                    {faq.question}
                    <ChevronDown
                      aria-hidden="true"
                      className="size-5 shrink-0 text-teal transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                    />
                  </summary>
                  <div className="px-5 pb-5 text-teal">
                    <Markdown source={faq.answer} />
                  </div>
                </details>
              ))}
            </div>
          </section>
        ))
      )}

      <Card
        elevation="inset"
        className="flex flex-col items-start gap-3 sm:flex-row sm:items-center"
      >
        <LifeBuoy aria-hidden="true" className="size-8 shrink-0 text-brand-strong" />
        <div className="flex-1">
          <h2 className="text-lg font-semibold">Still need help?</h2>
          <p className="text-sm text-teal">
            Our team replies Monday to Saturday. For complaints under the IT Rules, write to the
            Grievance Officer.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/contact" className={buttonClasses({ variant: 'primary' })}>
            Contact us
          </Link>
          <Link href="/grievance" className={buttonClasses()}>
            Grievance Officer
          </Link>
        </div>
      </Card>

      {faqs.length > 0 ? (
        <JsonLd
          data={{
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: faqs.map((faq) => ({
              '@type': 'Question',
              name: faq.question,
              acceptedAnswer: { '@type': 'Answer', text: plain(faq.answer) },
            })),
          }}
        />
      ) : null}
    </div>
  );
}
