/**
 * Phase 3 seed: plans and credit packs (the launch defaults, editable in the admin panel),
 * a few sellers on paid plans (one inside its reminder window) and lead credits.
 */
import { creditInstalments, dueInstalments, instalmentDueAt } from '@digimart/shared';
import { CreditReason, type PrismaClient, SubscriptionStatus } from '@prisma/client';

const DAY = 24 * 3600 * 1000;
const rupees = (value: number) => Math.round(value * 100);

export const PLANS = [
  {
    code: 'free',
    name: 'Free',
    description: 'Get listed and start receiving enquiries.',
    pricePaise: 0,
    productLimit: 25,
    creditsPerTerm: 0,
    featuredSlots: 0,
    premiumBadge: false,
    tier: 0,
    features: ['Up to 25 products', 'Unlimited enquiries', 'Buy lead credits as you need them'],
  },
  {
    code: 'silver',
    name: 'Silver',
    description: 'For growing suppliers.',
    pricePaise: rupees(11_999),
    productLimit: 200,
    creditsPerTerm: 300,
    featuredSlots: 0,
    premiumBadge: true,
    tier: 1,
    features: ['Up to 200 products', '300 lead credits a year', 'Premium supplier badge'],
  },
  {
    code: 'gold',
    name: 'Gold',
    description: 'More reach for established businesses.',
    pricePaise: rupees(24_999),
    productLimit: 1000,
    creditsPerTerm: 900,
    featuredSlots: 5,
    premiumBadge: true,
    tier: 2,
    features: [
      'Up to 1,000 products',
      '900 lead credits a year',
      'Premium supplier badge',
      '5 products featured on the homepage',
    ],
  },
  {
    code: 'platinum',
    name: 'Platinum',
    description: 'Maximum visibility for large catalogues.',
    pricePaise: rupees(49_999),
    productLimit: 5000,
    creditsPerTerm: 2400,
    featuredSlots: 15,
    premiumBadge: true,
    tier: 3,
    features: [
      'Up to 5,000 products',
      '2,400 lead credits a year',
      'Premium supplier badge',
      '15 products featured on the homepage',
    ],
  },
];

export const PACKS = [
  { code: 'credits-25', name: 'Starter pack', credits: 25, pricePaise: rupees(1_499) },
  { code: 'credits-100', name: 'Value pack', credits: 100, pricePaise: rupees(4_999) },
  { code: 'credits-300', name: 'Bulk pack', credits: 300, pricePaise: rupees(11_999) },
];

export async function seedBilling(
  prisma: PrismaClient,
): Promise<{ plans: number; packs: number; subscriptions: number }> {
  await prisma.plan.createMany({
    data: PLANS.map((plan, index) => ({ ...plan, durationDays: 365, sortOrder: (index + 1) * 10 })),
  });
  await prisma.creditPack.createMany({
    data: PACKS.map((pack, index) => ({ ...pack, sortOrder: (index + 1) * 10 })),
  });

  const plans = new Map(
    (
      await prisma.plan.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          creditsPerTerm: true,
          premiumBadge: true,
          tier: true,
        },
      })
    ).map((p) => [p.code, p]),
  );
  const now = Date.now();
  // Kerala: Gold, ending in 10 days (inside the reminder window; try /seller/billing and renew).
  // Surat: Silver, mid-term. Moradabad: Platinum, new.
  const terms = [
    { slug: 'kerala-spice-traders', plan: 'gold', startedDaysAgo: 355, used: 760 },
    { slug: 'surat-silk-mills', plan: 'silver', startedDaysAgo: 120, used: 70 },
    { slug: 'moradabad-brass-crafts', plan: 'platinum', startedDaysAgo: 5, used: 3 },
  ];
  let subscriptions = 0;
  for (const term of terms) {
    const company = await prisma.company.findUnique({
      where: { slug: term.slug },
      select: { id: true },
    });
    const plan = plans.get(term.plan);
    if (!company || !plan) continue;
    const startsAt = new Date(now - term.startedDaysAgo * DAY);
    const endsAt = new Date(startsAt.getTime() + 365 * DAY);
    const sub = await prisma.subscription.create({
      data: {
        companyId: company.id,
        planId: plan.id,
        status: SubscriptionStatus.ACTIVE,
        startsAt,
        endsAt,
      },
    });
    // Monthly instalments due so far (ADR-0015); `used` credits come out of the oldest ones.
    const amounts = creditInstalments(plan.creditsPerTerm, 365);
    let toSpend = term.used;
    for (const n of dueInstalments(startsAt, endsAt, 365, [], new Date(now))) {
      const amount = amounts[n - 1] ?? 0;
      const spent = Math.min(amount, toSpend);
      toSpend -= spent;
      await prisma.creditTransaction.create({
        data: {
          companyId: company.id,
          amount,
          remaining: amount - spent,
          reason: CreditReason.PLAN_GRANT,
          expiresAt: endsAt,
          subscriptionId: sub.id,
          instalment: n,
          note: `${plan.name} plan, month ${n} (seed)`,
          createdAt: instalmentDueAt(startsAt, n),
        },
      });
    }
    await prisma.company.update({
      where: { id: company.id },
      data: { isPremium: plan.premiumBadge, planTier: plan.tier, planName: plan.name },
    });
    subscriptions += 1;
  }

  // Every other approved seller gets a few launch credits so buy leads can be tried out.
  const others = await prisma.company.findMany({
    where: { slug: { notIn: terms.map((t) => t.slug) } },
    select: { id: true },
  });
  await prisma.creditTransaction.createMany({
    data: others.map((company) => ({
      companyId: company.id,
      amount: 10,
      remaining: 10,
      reason: CreditReason.ADMIN_GRANT,
      note: 'Launch credits (seed)',
    })),
  });

  return { plans: PLANS.length, packs: PACKS.length, subscriptions };
}
