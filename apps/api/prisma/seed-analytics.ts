/**
 * Phase 3 seed: 90 days of seller analytics (ADR-0016) so the dashboard charts have shape, plus
 * lead matches for the open buy leads and response rates. Deterministic (seeded random), so
 * re-seeding gives the same charts.
 */
import { lastDays, rankMatches } from '@digimart/shared';
import {
  CompanyStatus,
  MatchChannel,
  type PrismaClient,
  ProductStatus,
  RequirementStatus,
} from '@prisma/client';

/** mulberry32: tiny deterministic PRNG. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function seedAnalytics(
  prisma: PrismaClient,
  now = new Date(),
): Promise<{ statDays: number; matches: number }> {
  const rand = random(360);
  const days = lastDays(90, now);
  const companies = await prisma.company.findMany({
    where: { status: CompanyStatus.APPROVED },
    select: {
      id: true,
      planTier: true,
      products: {
        where: { status: ProductStatus.ACTIVE },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  const companyRows: {
    companyId: string;
    day: Date;
    productViews: number;
    profileViews: number;
    contactReveals: number;
    enquiries: number;
  }[] = [];
  const productRows: {
    productId: string;
    companyId: string;
    day: Date;
    views: number;
    enquiries: number;
  }[] = [];

  for (const company of companies) {
    // Paid sellers get more traffic; traffic grows gently over the 90 days, dips on Sundays.
    const base = 6 + company.planTier * 5 + rand() * 6;
    days.forEach((date, index) => {
      const day = new Date(`${date}T00:00:00Z`);
      const weekday = day.getUTCDay();
      const trend = 0.7 + (0.6 * index) / days.length;
      const level = base * trend * (weekday === 0 ? 0.55 : 1);
      let productViews = 0;
      let enquiries = 0;
      company.products.forEach((product, rank) => {
        // A few products carry most of the views.
        const share = 1 / (rank + 1.5);
        const views = Math.round(level * share * (0.5 + rand()));
        const productEnquiries = rand() < views / 120 ? 1 : 0;
        if (views === 0 && productEnquiries === 0) return;
        productRows.push({
          productId: product.id,
          companyId: company.id,
          day,
          views,
          enquiries: productEnquiries,
        });
        productViews += views;
        enquiries += productEnquiries;
      });
      companyRows.push({
        companyId: company.id,
        day,
        productViews,
        profileViews: Math.round(level * 0.35 * (0.5 + rand())),
        contactReveals: rand() < level / 40 ? 1 + Math.floor(rand() * 2) : 0,
        enquiries,
      });
    });
    await prisma.company.update({
      where: { id: company.id },
      data: { responseRate: 55 + Math.round(rand() * 40) },
    });
  }
  await prisma.companyDailyStat.createMany({ data: companyRows });
  await prisma.productDailyStat.createMany({ data: productRows });

  // Match the open buy leads the way the worker would, and mark them notified (as history).
  const leads = await prisma.requirement.findMany({
    where: { status: RequirementStatus.OPEN, categoryId: { not: null } },
    select: { id: true, categoryId: true, buyerId: true, city: true, state: true, createdAt: true },
  });
  let matches = 0;
  for (const lead of leads) {
    const sellers = await prisma.company.findMany({
      where: {
        status: CompanyStatus.APPROVED,
        ...(lead.buyerId ? { ownerId: { not: lead.buyerId } } : {}),
        products: {
          some: {
            status: ProductStatus.ACTIVE,
            OR: [{ categoryId: lead.categoryId! }, { category: { parentId: lead.categoryId! } }],
          },
        },
      },
      select: { id: true, planTier: true, city: true, state: true, responseRate: true },
    });
    const ranked = rankMatches(
      sellers.map((s) => ({ ...s, companyId: s.id, paid: s.planTier > 0 })),
      lead,
    );
    const created = await prisma.leadMatch.createMany({
      data: ranked.map((r) => ({
        requirementId: lead.id,
        companyId: r.companyId,
        rank: r.rank,
        cityMatch: r.cityMatch,
        channel: r.paid ? MatchChannel.INSTANT : MatchChannel.DIGEST,
        notifiedAt: lead.createdAt,
        createdAt: lead.createdAt,
      })),
      skipDuplicates: true,
    });
    matches += created.count;
  }
  return { statDays: companyRows.length, matches };
}
