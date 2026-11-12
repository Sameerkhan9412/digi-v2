import { Badge, buttonClasses, Card, cn } from '@digimart/ui';
import { Check, Coins } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckoutButton } from '@/components/billing/checkout-button';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { getCurrentUser } from '@/lib/auth/session';
import { type BillingSummary, getBillingSummary, getPricing, type PlanView } from '@/lib/billing';
import { rupees } from '@/lib/billing-format';
import { type SearchParams, textParam } from '@/lib/list-params';

export const metadata: Metadata = {
  title: 'Membership plans and pricing',
  description:
    'Simple annual plans for Indian suppliers: list more products, get lead credits to contact buyers, and feature your products. Prices in INR plus 18% GST.',
  alternates: { canonical: '/pricing' },
};

const n = (value: number) => new Intl.NumberFormat('en-IN').format(value);

type Viewer = 'guest' | 'buyer' | 'seller';

function PlanAction({
  plan,
  viewer,
  summary,
}: {
  plan: PlanView;
  viewer: Viewer;
  summary: BillingSummary | null;
}) {
  const current = summary?.plan.code === plan.code;
  if (viewer === 'guest') {
    return (
      <Link
        href="/login?callbackUrl=/pricing"
        className={buttonClasses({ variant: plan.isFree ? 'neutral' : 'primary', fullWidth: true })}
      >
        {plan.isFree ? 'Start free' : `Choose ${plan.name}`}
      </Link>
    );
  }
  if (viewer === 'buyer') {
    return (
      <Link
        href="/seller/onboarding"
        className={buttonClasses({ variant: plan.isFree ? 'neutral' : 'primary', fullWidth: true })}
      >
        Start selling
      </Link>
    );
  }
  if (plan.isFree) {
    return (
      <p className="text-center text-sm text-muted">
        {current ? 'Your current plan' : 'Applies automatically when a paid plan ends'}
      </p>
    );
  }
  const running = summary?.subscription ? summary.plan : null;
  if (running && !current && plan.pricePaise < running.pricePaise) {
    return (
      <p className="text-center text-sm text-muted">
        Available after your {running.name} plan ends
      </p>
    );
  }
  if (summary && !summary.paymentsEnabled) {
    return <p className="text-center text-sm text-muted">Online payments are coming soon</p>;
  }
  return (
    <CheckoutButton
      kind="PLAN"
      code={plan.code}
      fullWidth
      variant={current ? 'neutral' : 'primary'}
      label={
        current
          ? 'Renew for another year'
          : running
            ? `Upgrade to ${plan.name}`
            : `Buy ${plan.name}`
      }
    />
  );
}

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const highlight = textParam(await searchParams, 'renew', 40);
  const [pricing, me] = await Promise.all([getPricing(), getCurrentUser()]);
  const viewer: Viewer = !me ? 'guest' : me.company ? 'seller' : 'buyer';
  const summary = viewer === 'seller' ? await getBillingSummary('/pricing') : null;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-10 px-4 py-8 lg:px-6">
      <Breadcrumbs items={[{ name: 'Pricing', path: '/pricing' }]} />
      <header className="mx-auto max-w-2xl text-center">
        <h1 className="text-3xl font-semibold sm:text-4xl">Grow your business on Digimart 360</h1>
        <p className="mt-3 text-teal">
          One yearly payment, no auto-renewal. Prices exclude 18% GST; you get a GST invoice for
          input tax credit.
        </p>
        {summary?.subscription ? (
          <p className="mt-4 text-sm">
            You are on <strong>{summary.plan.name}</strong> until{' '}
            {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(
              new Date(summary.subscription.endsAt),
            )}{' '}
            · {n(summary.credits.balance)} lead credits left
          </p>
        ) : null}
      </header>

      {!pricing ? (
        <p className="text-center text-teal">
          Plans could not be loaded. Please try again shortly.
        </p>
      ) : (
        <>
          <section aria-labelledby="plans-heading">
            <h2 id="plans-heading" className="sr-only">
              Plans
            </h2>
            <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
              {pricing.plans.map((plan) => {
                const current = summary?.plan.code === plan.code;
                const featured = plan.code === 'gold' || plan.code === highlight;
                return (
                  <li key={plan.code}>
                    <Card
                      elevation={featured ? 'raised' : 'raised-sm'}
                      className={cn(
                        'flex h-full flex-col gap-4',
                        featured && 'ring-2 ring-brand-strong/40',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xl font-semibold">{plan.name}</h3>
                        {current ? (
                          <Badge variant="success">Current</Badge>
                        ) : plan.code === 'gold' ? (
                          <Badge variant="premium">Most popular</Badge>
                        ) : null}
                      </div>
                      {plan.description ? (
                        <p className="text-sm text-teal">{plan.description}</p>
                      ) : null}
                      <p>
                        <span className="font-heading text-3xl font-semibold">
                          {plan.isFree ? 'Free' : rupees(plan.pricePaise)}
                        </span>
                        {plan.isFree ? null : (
                          <span className="text-sm text-muted"> / year + GST</span>
                        )}
                      </p>
                      {plan.isFree ? null : (
                        <p className="-mt-3 text-xs text-muted">
                          {rupees(plan.totalPaise)} including GST
                        </p>
                      )}
                      <ul className="flex flex-1 flex-col gap-2 text-sm">
                        {[
                          `Up to ${n(plan.productLimit)} products`,
                          plan.creditsPerTerm
                            ? `${n(plan.creditsPerMonth)} lead credits every month (${n(plan.creditsPerTerm)} a year)`
                            : 'Buy lead credits as you need them',
                          plan.isFree
                            ? 'Matching buy leads in a daily email'
                            : 'Matching buy leads emailed the moment they are posted',
                          'Seller analytics: views, contact reveals, enquiries',
                          ...(plan.tier >= 2
                            ? ['Products in homepage Featured Products', 'Higher ranking in search']
                            : []),
                          ...(plan.featuredSlots
                            ? [`Pick ${plan.featuredSlots} products to feature first`]
                            : []),
                          ...(plan.tier >= 3
                            ? ['Your logo in Premium Brands on the homepage']
                            : []),
                          ...(plan.tier > 0
                            ? [`${plan.name} badge on your products and profile`]
                            : []),
                          'Unlimited enquiries from buyers',
                        ].map((feature) => (
                          <li key={feature} className="flex items-start gap-2">
                            <Check
                              aria-hidden="true"
                              className="mt-0.5 size-4 shrink-0 text-brand-strong"
                            />
                            {feature}
                          </li>
                        ))}
                      </ul>
                      <PlanAction plan={plan} viewer={viewer} summary={summary} />
                    </Card>
                  </li>
                );
              })}
            </ul>
          </section>

          <section
            id="credits"
            aria-labelledby="credits-heading"
            className="scroll-mt-40 rounded-card p-6 shadow-neu-inset"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-xl">
                <h2 id="credits-heading" className="flex items-center gap-2 text-2xl font-semibold">
                  <Coins aria-hidden="true" className="size-6 text-accent-strong" />
                  Lead credit packs
                </h2>
                <p className="mt-2 text-sm text-teal">
                  Unlocking a buyer’s contact details on a buy lead uses {pricing.creditsPerUnlock}{' '}
                  credit; opening the same lead again is free. Pack credits never expire and work
                  with any plan.
                </p>
              </div>
              {summary ? (
                <p className="rounded-full px-4 py-2 text-sm font-semibold shadow-neu-raised-sm">
                  Balance: {n(summary.credits.balance)} credits
                </p>
              ) : null}
            </div>
            <ul className="mt-5 grid gap-4 sm:grid-cols-3">
              {pricing.packs.map((pack) => (
                <li key={pack.code}>
                  <Card elevation="raised-sm" className="flex h-full flex-col gap-2">
                    <h3 className="font-semibold">{pack.name}</h3>
                    <p className="font-heading text-2xl font-semibold">{n(pack.credits)} credits</p>
                    <p className="text-sm text-teal">
                      {rupees(pack.pricePaise)} + GST · {rupees(pack.perCreditPaise)} per credit
                    </p>
                    <div className="mt-auto pt-2">
                      {viewer === 'seller' && summary?.paymentsEnabled ? (
                        <CheckoutButton
                          kind="CREDIT_PACK"
                          code={pack.code}
                          fullWidth
                          variant="accent"
                          label={`Buy ${pack.credits} credits`}
                        />
                      ) : viewer === 'seller' ? (
                        <p className="text-sm text-muted">Online payments are coming soon</p>
                      ) : (
                        <Link
                          href={
                            viewer === 'guest'
                              ? '/login?callbackUrl=/pricing%23credits'
                              : '/seller/onboarding'
                          }
                          className={buttonClasses({ fullWidth: true })}
                        >
                          {viewer === 'guest' ? 'Sign in to buy' : 'Start selling to buy'}
                        </Link>
                      )}
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="faq-heading" className="mx-auto max-w-3xl">
            <h2 id="faq-heading" className="mb-4 text-2xl font-semibold">
              Questions about plans
            </h2>
            <dl className="flex flex-col gap-4 text-sm">
              {[
                [
                  'Does my plan renew automatically?',
                  'No. Plans are a one-time yearly payment. We email you 15, 7 and 1 days before it ends; renewing early adds a full year after your current end date.',
                ],
                [
                  'What happens when I upgrade?',
                  'The new plan starts at once and the unused days of your current plan are credited against the price. The old plan’s unused credits are replaced by the new plan’s monthly credits.',
                ],
                [
                  'What if my plan ends?',
                  'You move to the Free plan. Products above its limit return to drafts (nothing is deleted) and come back with one click after you renew. Unused plan credits expire; pack credits stay.',
                ],
                [
                  'Will I get a GST invoice?',
                  'Yes, by email and in your dashboard, with your GSTIN from your company profile so you can claim input tax credit.',
                ],
              ].map(([question, answer]) => (
                <div key={question} className="rounded-card p-4 shadow-neu-raised-sm">
                  <dt className="font-semibold">{question}</dt>
                  <dd className="mt-1 text-teal">{answer}</dd>
                </div>
              ))}
            </dl>
          </section>
        </>
      )}
    </div>
  );
}
