import { PrismaClient } from '@prisma/client';
import { CrmCollector } from '../src/crm/collector';
import { CrmEngine } from '../src/crm/engine';
import type { PrismaService } from '../src/prisma/prisma.service';

/**
 * Smart TeleCRM (ADR-0028) against real PostgreSQL: a registration becomes a Hot Lead with 60
 * points, in the call-first queue with a first-contact task; later activity raises the score;
 * duplicates never double count; historical sync scores nothing; CRM rows never touch the
 * marketplace tables.
 */
describe('Smart TeleCRM (e2e)', () => {
  const url = process.env.DATABASE_URL ?? '';
  const prisma = new PrismaClient({ datasourceUrl: url });
  const ctx = { prisma };
  let collector: CrmCollector;
  let engine: CrmEngine;

  // The worker classes only need the Prisma client, which the test app already has.
  const run = async () => {
    await collector.collect(new Date());
    return engine.processPending(500);
  };
  const lead = (email: string) =>
    ctx.prisma.crmLead.findFirstOrThrow({
      where: { email },
      include: { tags: true, followUps: true, scoreEntries: true, activities: true },
    });

  beforeAll(async () => {
    if (!/test/.test(new URL(url).pathname))
      throw new Error('Refusing to wipe a non-test database');
    await prisma.$executeRawUnsafe(
      'TRUNCATE "RefreshToken", "OAuthAccount", "EmailOtp", "Notification", "NotificationPreference", "Message", "Quotation", "LeadUnlock", "Enquiry", "Requirement", "CreditTransaction", "Invoice", "InvoiceSequence", "Refund", "PaymentEvent", "Subscription", "Payment", "Plan", "CreditPack", "Company", "User", "Category", "CrmEvent", "CrmSetting", "CrmScoringRule" RESTART IDENTITY CASCADE',
    );
    const service = prisma as unknown as PrismaService;
    collector = new CrmCollector(service);
    engine = new CrmEngine(service);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates a Hot Lead with 60 points for a new registration', async () => {
    await ctx.prisma.crmStaff.deleteMany();
    const caller = await ctx.prisma.user.create({
      data: { email: 'caller@digimart.example', name: 'Asha (telecaller)' },
    });
    await ctx.prisma.crmStaff.create({ data: { userId: caller.id, role: 'TELECALLER' } });
    await ctx.prisma.user.create({
      data: { email: 'new@buyer.example', name: 'Priya Shah', phone: '+919000000001' },
    });

    const result = await run();
    expect(result.failed).toBe(0);

    const created = await lead('new@buyer.example');
    expect(created.score).toBe(60);
    expect(created.temperature).toBe('HOT');
    expect(created.source).toBe('REGISTRATION');
    expect(created.status).toBe('NEW');
    expect(created.assignedToId).toBe(caller.id);
    expect(created.tags.map((t) => t.tag)).toContain('NEW_REGISTRATION');
    expect(created.followUps).toEqual([
      expect.objectContaining({ kind: 'FIRST_CONTACT', status: 'OPEN', assigneeId: caller.id }),
    ]);
    expect(created.scoreEntries[0]).toEqual(
      expect.objectContaining({ type: 'REGISTERED', points: 60 }),
    );

    // The assignee and nobody else is alerted.
    const alerts = await ctx.prisma.notification.findMany({ where: { userId: caller.id } });
    expect(alerts.map((a) => a.title)).toEqual(
      expect.arrayContaining(['New registration', 'New lead assigned']),
    );
  });

  it('does not create staff or admin leads, and never duplicates a lead or its score', async () => {
    await ctx.prisma.user.create({ data: { email: 'boss@digimart.example', role: 'ADMIN' } });
    await run();
    await run();
    await run();
    expect(await ctx.prisma.crmLead.count({ where: { email: 'boss@digimart.example' } })).toBe(0);
    expect(await ctx.prisma.crmLead.count({ where: { email: 'caller@digimart.example' } })).toBe(0);
    const again = await lead('new@buyer.example');
    expect(again.score).toBe(60);
    expect(await ctx.prisma.crmLead.count({ where: { email: 'new@buyer.example' } })).toBe(1);
  });

  it('scores an enquiry, caps repeats and shows the reason', async () => {
    const buyer = await ctx.prisma.user.findUniqueOrThrow({
      where: { email: 'new@buyer.example' },
    });
    const seller = await ctx.prisma.company.create({
      data: {
        owner: { create: { email: 'seller@kerala.example', name: 'Ravi', role: 'SELLER' } },
        name: 'Kerala Spice Traders',
        slug: 'kerala-spice',
        businessType: 'EXPORTER',
        city: 'Kochi',
        state: 'Kerala',
        status: 'APPROVED',
      },
    });
    for (let i = 0; i < 5; i += 1) {
      await ctx.prisma.enquiry.create({
        data: {
          companyId: seller.id,
          buyerId: buyer.id,
          name: 'Priya',
          email: 'new@buyer.example',
          message: `Need pepper ${i}`,
        },
      });
    }
    await run();
    const after = await lead('new@buyer.example');
    // 60 registration + 3 enquiries x 35 (cap of 3); the other two scored 0.
    expect(after.score).toBe(60 + 105);
    expect(after.temperature).toBe('SUPER_HOT');
    expect(after.tags.map((t) => t.tag)).toContain('ACTIVE_BUYER');
    const zero = after.scoreEntries.filter((e) => e.type === 'ENQUIRY_SUBMITTED' && e.points === 0);
    expect(zero).toHaveLength(2);
    expect(zero[0]?.reason).toMatch(/limit/);

    // The seller's own lead picks up the profile (seller type, profile completed).
    const sellerLead = await lead('seller@kerala.example');
    expect(sellerLead.customerType).toBe('SELLER');
    expect(sellerLead.activities.map((a) => a.type)).toEqual(
      expect.arrayContaining(['REGISTERED', 'PROFILE_COMPLETED']),
    );
  });

  it('turns checkout, failed payment and a verified payment into intent and conversion', async () => {
    const seller = await ctx.prisma.user.findUniqueOrThrow({
      where: { email: 'seller@kerala.example' },
      include: { company: true },
    });
    const plan = await ctx.prisma.plan.create({
      data: { code: 'gold', name: 'Gold', pricePaise: 100000, productLimit: 50 },
    });
    const base = {
      companyId: seller.company!.id,
      userId: seller.id,
      kind: 'PLAN' as const,
      planId: plan.id,
      description: 'Gold plan',
      listPricePaise: 100000,
      taxablePaise: 100000,
      gstPaise: 18000,
      amountPaise: 118000,
    };
    // Started long ago and never paid: abandoned.
    await ctx.prisma.payment.create({
      data: {
        ...base,
        razorpayOrderId: 'order_abandoned',
        createdAt: new Date(Date.now() - 3 * 3600 * 1000),
      },
    });
    await ctx.prisma.payment.create({
      data: {
        ...base,
        razorpayOrderId: 'order_failed',
        status: 'FAILED',
        failedAt: new Date(),
        failureReason: 'card declined',
      },
    });
    await run();
    let state = await lead('seller@kerala.example');
    expect(state.tags.map((t) => t.tag)).toEqual(
      expect.arrayContaining(['CHECKOUT_ABANDONED', 'PAYMENT_FAILED']),
    );

    await ctx.prisma.payment.create({
      data: {
        ...base,
        razorpayOrderId: 'order_paid',
        razorpayPaymentId: 'pay_1',
        status: 'PAID',
        paidAt: new Date(),
      },
    });
    await run();
    state = await lead('seller@kerala.example');
    expect(state.status).toBe('CONVERTED');
    expect(state.convertedAt).not.toBeNull();
    const tags = state.tags.map((t) => t.tag);
    expect(tags).not.toContain('CHECKOUT_ABANDONED');
    expect(tags).not.toContain('PAYMENT_FAILED');
  });

  it('handles existing customers without scoring or alerting them', async () => {
    await ctx.prisma.user.create({
      data: {
        email: 'old@customer.example',
        name: 'Old Customer',
        createdAt: new Date('2025-01-05'),
      },
    });
    const before = await ctx.prisma.notification.count();
    const found = await collector.collectHistorical(new Date());
    expect(found).toBeGreaterThan(0);
    await engine.processPending(500);
    const old = await lead('old@customer.example');
    expect(old.source).toBe('HISTORICAL_SYNC');
    expect(old.score).toBe(0);
    expect(old.temperature).toBe('UNSCORED');
    expect(old.assignedToId).toBeNull();
    expect(old.scoreEntries).toHaveLength(0);
    expect(await ctx.prisma.notification.count()).toBe(before);
  });

  it('applies inactivity deductions once per quiet period', async () => {
    const current = await lead('new@buyer.example');
    await ctx.prisma.crmLead.update({
      where: { id: current.id },
      data: { lastActivityAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) },
    });
    const first = await engine.runDaily(new Date());
    expect(first.deductions).toBeGreaterThanOrEqual(1);
    const second = await engine.runDaily(new Date());
    expect(second.deductions).toBe(0);
  });

  it('treats a new customer as a registration even when another event arrives first', async () => {
    const caller = await ctx.prisma.user.findUniqueOrThrow({
      where: { email: 'caller@digimart.example' },
    });

    // Real sign-ups verify the email a few milliseconds BEFORE the account row is stamped, so the
    // "email verified" event sorts ahead of "registered".
    const createdAt = new Date();
    const early = await ctx.prisma.user.create({
      data: {
        email: 'early.verified@buyer.example',
        name: 'Early Verified',
        createdAt,
        emailVerified: new Date(createdAt.getTime() - 5),
      },
    });
    await run();
    let state = await lead('early.verified@buyer.example');
    expect(state.source).toBe('REGISTRATION');
    expect(state.assignedToId).toBe(caller.id);
    expect(state.followUps).toEqual([
      expect.objectContaining({ kind: 'FIRST_CONTACT', status: 'OPEN' }),
    ]);
    expect(state.score).toBe(65); // 60 registration + 5 email verified
    expect(state.tags.map((t) => t.tag)).toContain('NEW_REGISTRATION');
    const alerts = await ctx.prisma.notification.findMany({ where: { userId: caller.id } });
    expect(
      alerts.some((a) => a.body?.includes('Early Verified') && a.title === 'New registration'),
    ).toBe(true);

    // The sign-in event is written by the API the instant the account exists, before the
    // collector has seen the registration.
    const racer = await ctx.prisma.user.create({
      data: { email: 'race.login@buyer.example', name: 'Race Login' },
    });
    await ctx.prisma.crmEvent.create({
      data: {
        eventKey: `login:${racer.id}:race`,
        userId: racer.id,
        type: 'LOGIN',
        occurredAt: new Date(),
      },
    });
    await engine.processPending(500); // the sign-in event is processed alone, first
    state = await lead('race.login@buyer.example');
    expect(state.source).toBe('REGISTRATION');
    expect(state.followUps).toHaveLength(1);
    await run(); // the registration event arrives afterwards
    state = await lead('race.login@buyer.example');
    expect(await ctx.prisma.crmLead.count({ where: { userId: racer.id } })).toBe(1);
    expect(state.score).toBe(65); // 60 registration + 5 sign-in, counted once
    expect(state.followUps).toHaveLength(1);

    // An old customer who signs in after the CRM is on is not a registration.
    await ctx.prisma.user.create({
      data: {
        email: 'old.timer@buyer.example',
        name: 'Old Timer',
        createdAt: new Date('2025-06-01'),
      },
    });
    const oldUser = await ctx.prisma.user.findUniqueOrThrow({
      where: { email: 'old.timer@buyer.example' },
    });
    await ctx.prisma.crmEvent.create({
      data: {
        eventKey: `login:${oldUser.id}:x`,
        userId: oldUser.id,
        type: 'LOGIN',
        occurredAt: new Date(),
      },
    });
    await engine.processPending(500);
    const oldLead = await lead('old.timer@buyer.example');
    expect(oldLead.source).toBe('HISTORICAL_SYNC');
    expect(oldLead.assignedToId).toBeNull();
    expect(oldLead.followUps).toHaveLength(0);
    void early;
  });

  it('never breaks the marketplace when CRM data is empty or removed', async () => {
    await ctx.prisma.$executeRawUnsafe('TRUNCATE "CrmEvent"');
    await ctx.prisma.crmLead.deleteMany();
    expect(await ctx.prisma.user.count()).toBeGreaterThan(0);
    expect(await ctx.prisma.enquiry.count()).toBe(5);
  });
});
