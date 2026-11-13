import { APP_NAME } from '@digimart/shared';
import { buttonClasses } from '@digimart/ui';
import {
  BadgeCheck,
  Globe2,
  Inbox,
  MessageSquare,
  PackagePlus,
  Rocket,
  Send,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { getCurrentUser } from '@/lib/auth/session';
import { getPricing } from '@/lib/billing';
import { rupees } from '@/lib/billing-format';

export const metadata: Metadata = {
  title: 'Sell on Digimart 360: list products free and get buyer enquiries',
  description:
    'Manufacturers, exporters, wholesalers and service providers: list your products free, receive buyer enquiries and buy leads, send quotations and get your own business website.',
  alternates: { canonical: '/sell' },
};

const BENEFITS = [
  {
    icon: Inbox,
    title: 'Enquiries and buy leads',
    text: 'Buyers contact you directly. Requirements in your categories reach you as leads.',
  },
  {
    icon: Send,
    title: 'Quotations on the platform',
    text: 'Reply with a priced quotation. Buyers compare quotes side by side.',
  },
  {
    icon: ShieldCheck,
    title: 'Verified badge',
    text: 'Add your GST number and earn the verified badge that buyers look for.',
  },
  {
    icon: MessageSquare,
    title: 'Live chat',
    text: 'Talk to buyers in real time and share files, without sharing your number first.',
  },
  {
    icon: Globe2,
    title: 'Reach export buyers',
    text: 'Appear on the exporters page by destination country and category.',
  },
  {
    icon: TrendingUp,
    title: 'Analytics',
    text: 'See product views, enquiries and what brings buyers to you.',
  },
];

const STEPS = [
  {
    icon: PackagePlus,
    title: 'List',
    text: 'Create your company profile and add products, or upload a spreadsheet.',
  },
  {
    icon: Inbox,
    title: 'Get leads',
    text: 'Receive enquiries and matching buy leads by email and in your inbox.',
  },
  {
    icon: Rocket,
    title: 'Grow',
    text: 'Send quotes, win orders, and move to a plan with more products and lead credits.',
  },
];

const n = (value: number) => new Intl.NumberFormat('en-IN').format(value);

export default async function SellPage() {
  const [user, pricing] = await Promise.all([getCurrentUser(), getPricing()]);
  const startHref = user ? '/seller/onboarding' : '/login?callbackUrl=/seller/onboarding';
  const ctaLabel = user?.company ? 'Open seller dashboard' : 'Start selling free';
  const ctaHref = user?.company ? '/seller' : startHref;
  const plans = pricing?.plans.slice(0, 3) ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-6">
      <Breadcrumbs items={[{ name: 'Sell', path: '/sell' }]} />

      <section className="mt-6 rounded-card bg-surface p-6 shadow-neu-raised sm:p-10">
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-strong">
          <BadgeCheck aria-hidden="true" className="size-4" />
          Free to start. No card needed.
        </p>
        <h1 className="mt-2 max-w-3xl text-3xl font-semibold leading-tight sm:text-4xl">
          Sell to buyers across India and abroad on {APP_NAME}
        </h1>
        <p className="mt-3 max-w-2xl text-lg text-teal">
          List your products, get enquiries every day and turn them into orders. Setting up takes
          about ten minutes.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href={ctaHref} className={buttonClasses({ variant: 'accent', size: 'lg' })}>
            {ctaLabel}
          </Link>
          <Link href="/pricing" className={buttonClasses({ variant: 'neutral', size: 'lg' })}>
            See plans
          </Link>
        </div>
      </section>

      <section aria-labelledby="benefits" className="mt-12">
        <h2 id="benefits" className="text-2xl font-semibold">
          Why sellers choose {APP_NAME}
        </h2>
        <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="rounded-card bg-surface p-5 shadow-neu-raised-sm">
              <Icon aria-hidden="true" className="size-6 text-brand-strong" />
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-teal">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="how" className="mt-12">
        <h2 id="how" className="text-2xl font-semibold">
          How it works
        </h2>
        <ol className="mt-5 grid gap-4 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, text }, index) => (
            <li key={title} className="flex gap-4 rounded-card p-5 shadow-neu-inset">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-strong font-semibold text-white"
              >
                {index + 1}
              </span>
              <div>
                <h3 className="flex items-center gap-2 font-semibold">
                  <Icon aria-hidden="true" className="size-5 text-teal" />
                  {title}
                </h3>
                <p className="mt-1 text-sm text-teal">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {plans.length > 0 ? (
        <section aria-labelledby="plans" className="mt-12">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="plans" className="text-2xl font-semibold">
              Plans that grow with you
            </h2>
            <Link
              href="/pricing"
              className="text-sm font-semibold text-brand-strong hover:underline"
            >
              Compare all plans →
            </Link>
          </div>
          <ul className="mt-5 grid gap-4 md:grid-cols-3">
            {plans.map((plan) => (
              <li key={plan.code} className="rounded-card bg-surface p-5 shadow-neu-raised-sm">
                <h3 className="font-semibold">{plan.name}</h3>
                <p className="mt-1 font-heading text-2xl font-semibold">
                  {plan.isFree ? 'Free' : `${rupees(plan.pricePaise)} / year`}
                </p>
                <ul className="mt-3 space-y-1 text-sm text-teal">
                  <li>Up to {n(plan.productLimit)} products</li>
                  {plan.creditsPerTerm > 0 ? <li>{n(plan.creditsPerTerm)} lead credits</li> : null}
                  {plan.featuredSlots > 0 ? <li>{plan.featuredSlots} homepage features</li> : null}
                </ul>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted">Paid plans are charged in INR plus 18% GST.</p>
        </section>
      ) : null}

      <section
        id="websites"
        aria-labelledby="websites-title"
        className="mt-12 scroll-mt-28 rounded-card bg-navy p-6 text-white shadow-neu-raised sm:p-10"
      >
        <Sparkles aria-hidden="true" className="size-8" />
        <h2 id="websites-title" className="mt-2 font-heading text-2xl font-semibold">
          Get your own business website
        </h2>
        <p className="mt-2 max-w-2xl text-white/90">
          Turn your {APP_NAME} profile and products into a branded website. Choose a template, set
          your colours, and publish on a {APP_NAME} address or your own domain. Enquiries from your
          site land in the same inbox, so nothing is entered twice.
        </p>
        <Link
          href={user?.company ? '/seller/website' : startHref}
          className={buttonClasses({ variant: 'accent', className: 'mt-5' })}
        >
          {user?.company ? 'Open My Website' : 'Start selling to build your site'}
        </Link>
      </section>

      <section className="mt-12 rounded-card p-6 text-center shadow-neu-inset sm:p-10">
        <h2 className="text-2xl font-semibold">Ready to reach more buyers?</h2>
        <Link
          href={ctaHref}
          className={buttonClasses({ variant: 'accent', size: 'lg', className: 'mt-5' })}
        >
          {ctaLabel}
        </Link>
      </section>
    </div>
  );
}
