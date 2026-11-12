import { buttonClasses, Badge } from '@digimart/ui';
import { CalendarClock, FileText, Lock, Mail, MapPin, Phone, UserRound } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { getBuyLead } from '@/lib/account';
import { getCurrentUser } from '@/lib/auth/session';
import { getBillingSummary } from '@/lib/billing';
import { budgetText, formatDate, locationText, timeAgo } from '@/lib/format';
import { UnlockButton } from './unlock-button';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lead = await getBuyLead((await params).id);
  if (!lead) return { title: 'Buy lead not found' };
  const where = lead.city ? ` in ${lead.city}` : '';
  return {
    title: `Buy lead: ${lead.title}${where}`,
    description:
      `${lead.quantity ? `${lead.quantity} ${lead.unit ?? ''} · ` : ''}${lead.title}${where}. Send your quotation on Digimart 360.`.trim(),
    alternates: { canonical: `/buy-leads/${lead.id}` },
  };
}

/** One buy lead. Contact details and attachments appear once the viewer's company unlocks it. */
export default async function BuyLeadPage({ params }: Props) {
  const { id } = await params;
  const [lead, user] = await Promise.all([getBuyLead(id), getCurrentUser()]);
  if (!lead) notFound();

  const budget = budgetText(lead.budget);
  const facts: [string, string | null][] = [
    ['Quantity', lead.quantity ? `${lead.quantity} ${lead.unit ?? ''}`.trim() : null],
    ['Budget', budget],
    ['Timeline', lead.timeline],
    ['Category', lead.category?.name ?? null],
    ['Delivery location', [locationText(lead), lead.country].join(', ')],
    ['Posted', formatDate(lead.createdAt)],
  ];
  const loginHref = `/login?callbackUrl=${encodeURIComponent(`/buy-leads/${lead.id}`)}`;
  const isSeller = Boolean(user?.company);
  // Credit balance for the unlock button (sellers who have not unlocked this lead yet).
  const credits =
    isSeller && !lead.unlocked
      ? ((await getBillingSummary(`/buy-leads/${id}`))?.credits.balance ?? null)
      : null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 lg:px-6">
      <Breadcrumbs
        items={[
          { name: 'Buy leads', path: '/buy-leads' },
          { name: lead.title, path: `/buy-leads/${lead.id}` },
        ]}
      />
      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <article className="flex flex-col gap-5 rounded-card bg-surface p-6 shadow-neu-raised">
          <div className="flex flex-wrap items-center gap-2">
            {lead.category ? <Badge>{lead.category.name}</Badge> : null}
            {lead.quotationCount > 0 ? (
              <Badge variant="warning">
                {lead.quotationCount} {lead.quotationCount === 1 ? 'quote' : 'quotes'} sent
              </Badge>
            ) : (
              <Badge variant="success">Be the first to quote</Badge>
            )}
          </div>
          <h1 className="text-2xl font-semibold leading-tight">{lead.title}</h1>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-teal">
            <span className="flex items-center gap-1">
              <MapPin aria-hidden="true" className="size-4" />
              {locationText(lead)}
            </span>
            <span className="flex items-center gap-1">
              <CalendarClock aria-hidden="true" className="size-4" />
              <time dateTime={lead.createdAt}>{timeAgo(lead.createdAt)}</time>
            </span>
          </p>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {facts
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label} className="rounded-control p-3 shadow-neu-inset">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
          </dl>
          {lead.description ? (
            <section aria-labelledby="lead-details">
              <h2 id="lead-details" className="text-lg font-semibold">
                Requirement details
              </h2>
              <p className="mt-2 whitespace-pre-line leading-relaxed">{lead.description}</p>
            </section>
          ) : null}
          {lead.attachments.length > 0 ? (
            <section aria-labelledby="lead-files">
              <h2 id="lead-files" className="text-lg font-semibold">
                Attachments
              </h2>
              <ul className="mt-2 flex flex-col gap-2">
                {lead.attachments.map((file) => (
                  <li key={file.publicId}>
                    <a
                      href={file.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-brand-strong underline"
                    >
                      <FileText aria-hidden="true" className="size-4" />
                      {file.name}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </article>

        <aside aria-labelledby="buyer-contact" className="lg:sticky lg:top-40 lg:self-start">
          <div className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-neu-raised">
            <h2 id="buyer-contact" className="text-lg font-semibold">
              Buyer contact
            </h2>
            {lead.contact ? (
              <ul className="flex flex-col gap-2 text-sm">
                <li className="flex items-center gap-2">
                  <UserRound aria-hidden="true" className="size-4 text-teal" />
                  {lead.contact.name}
                </li>
                {lead.contact.phone ? (
                  <li className="flex items-center gap-2">
                    <Phone aria-hidden="true" className="size-4 text-teal" />
                    <a href={`tel:${lead.contact.phone}`} className="text-brand-strong underline">
                      {lead.contact.phone}
                    </a>
                  </li>
                ) : null}
                <li className="flex items-center gap-2">
                  <Mail aria-hidden="true" className="size-4 text-teal" />
                  <a
                    href={`mailto:${lead.contact.email}`}
                    className="break-all text-brand-strong underline"
                  >
                    {lead.contact.email}
                  </a>
                </li>
              </ul>
            ) : (
              <p className="flex items-start gap-2 text-sm text-muted">
                <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                The buyer’s name, phone and email are hidden until a supplier unlocks this lead.
              </p>
            )}
            {lead.contact && !lead.unlocked ? (
              <p className="text-sm text-muted">This is your requirement.</p>
            ) : lead.unlocked ? (
              <p className="text-sm text-muted">
                Unlocked by your company. Call or email the buyer.
              </p>
            ) : !user ? (
              <Link
                href={loginHref}
                className={buttonClasses({ variant: 'primary', fullWidth: true })}
              >
                Sign in as a supplier
              </Link>
            ) : !isSeller ? (
              <>
                <p className="text-sm text-muted">Only suppliers can respond to buy leads.</p>
                <Link
                  href="/seller/onboarding"
                  className={buttonClasses({ variant: 'accent', fullWidth: true })}
                >
                  Start selling, free
                </Link>
              </>
            ) : (
              <UnlockButton leadId={lead.id} credits={credits} />
            )}
            {isSeller && !(lead.contact && !lead.unlocked) ? (
              <Link
                href={`/seller/quotations/new?requirementId=${lead.id}`}
                className={buttonClasses({ variant: 'primary', fullWidth: true })}
              >
                Send Quote
              </Link>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}
