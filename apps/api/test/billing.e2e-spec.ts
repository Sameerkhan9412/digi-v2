import { financialYear } from '@digimart/shared';
import request from 'supertest';
import { RedisService } from '../src/redis/redis.service';
import { createTestApp, resetDatabase, type TestContext } from './utils';

/**
 * Phase 3 billing against real PostgreSQL + Redis with an in-memory Razorpay: pricing, orders
 * with GST, checkout signatures, webhook-driven fulfilment (idempotent), the server-side
 * fallback, upgrades and downgrades, plan limits, lead credits, invoices and refunds.
 */
describe('Billing (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const tokens = { seller: '', free: '', admin: '', buyer: '' };
  const ids = { company: '', freeCompany: '', requirement: '', category: '' };
  const fy = financialYear(new Date());

  async function signIn(email: string): Promise<string> {
    await http().post('/api/v1/auth/otp/request').send({ email }).expect(202);
    const res = await http()
      .post('/api/v1/auth/otp/verify')
      .send({ email, code: ctx.mail.lastCodeFor(email) })
      .expect(200);
    return (res.body as { data: { accessToken: string } }).data.accessToken;
  }

  async function order(token: string, kind: 'PLAN' | 'CREDIT_PACK', code: string) {
    const res = await http()
      .post('/api/v1/payments/orders')
      .set(bearer(token))
      .send({ kind, code })
      .expect(201);
    return res.body.data as {
      paymentId: string;
      razorpayOrderId: string;
      amountPaise: number;
      quote: Record<string, number | string | null>;
    };
  }

  /** Buyer pays; Razorpay sends payment.captured. */
  async function payByWebhook(orderId: string, eventId?: string) {
    const payment = ctx.razorpay.pay(orderId);
    const hook = ctx.razorpay.webhook(
      'payment.captured',
      { payment: { entity: payment } },
      eventId,
    );
    const res = await http()
      .post('/api/v1/payments/webhooks/razorpay')
      .set(hook.headers)
      .send(hook.body)
      .expect(200);
    return { payment, response: res.body.data as { status: string } };
  }

  const balance = async (token: string) =>
    (await http().get('/api/v1/seller/billing').set(bearer(token)).expect(200)).body.data.credits
      .balance as number;

  beforeAll(async () => {
    ctx = await createTestApp();
    await resetDatabase(ctx.prisma);
    const p = ctx.prisma;
    await p.$executeRawUnsafe('TRUNCATE "AdminAuditLog" CASCADE');

    await p.plan.createMany({
      data: [
        { code: 'free', name: 'Free', pricePaise: 0, productLimit: 1, sortOrder: 10 },
        {
          code: 'silver',
          name: 'Silver',
          pricePaise: 1_199_900,
          productLimit: 200,
          creditsPerTerm: 300,
          premiumBadge: true,
          tier: 1,
          sortOrder: 20,
        },
        {
          code: 'gold',
          name: 'Gold',
          pricePaise: 2_499_900,
          productLimit: 1000,
          creditsPerTerm: 900,
          featuredSlots: 5,
          premiumBadge: true,
          tier: 2,
          sortOrder: 30,
        },
      ],
    });
    await p.creditPack.create({
      data: { code: 'credits-25', name: 'Starter pack', credits: 25, pricePaise: 149_900 },
    });

    const category = await p.category.create({ data: { name: 'Spices', slug: 'spices' } });
    ids.category = category.id;
    const company = await p.company.create({
      data: {
        owner: { create: { email: 'owner@kerala.example', name: 'Ravi Menon', role: 'SELLER' } },
        name: 'Kerala Spice Traders',
        slug: 'kerala-spice-traders',
        businessType: 'EXPORTER',
        gstNumber: '32ABCDE1234F1Z5',
        city: 'Kochi',
        state: 'Kerala',
        status: 'APPROVED',
      },
    });
    ids.company = company.id;
    const free = await p.company.create({
      data: {
        owner: { create: { email: 'owner@free.example', name: 'Neha Rao', role: 'SELLER' } },
        name: 'Bengaluru Packaging',
        slug: 'bengaluru-packaging',
        businessType: 'MANUFACTURER',
        city: 'Bengaluru',
        state: 'Karnataka',
        status: 'APPROVED',
      },
    });
    ids.freeCompany = free.id;
    await p.user.create({ data: { email: 'admin@e2e.example', name: 'Admin', role: 'ADMIN' } });
    const buyer = await p.user.create({ data: { email: 'buyer@e2e.example', name: 'Priya' } });
    ids.requirement = (
      await p.requirement.create({
        data: {
          buyerId: buyer.id,
          title: 'Need 2 tonnes of black pepper',
          contactName: 'Priya',
          contactEmail: 'buyer@e2e.example',
          contactPhone: '+919000010100',
          status: 'OPEN',
        },
      })
    ).id;

    tokens.seller = await signIn('owner@kerala.example');
    tokens.free = await signIn('owner@free.example');
    tokens.admin = await signIn('admin@e2e.example');
    tokens.buyer = await signIn('buyer@e2e.example');
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  beforeEach(() => ctx.jobs.clear());

  it('publishes plans and packs with GST-inclusive totals', async () => {
    const res = await http().get('/api/v1/pricing').expect(200);
    expect(res.body.data.plans.map((p: { code: string }) => p.code)).toEqual([
      'free',
      'silver',
      'gold',
    ]);
    expect(res.body.data.plans[1]).toMatchObject({ pricePaise: 1_199_900, totalPaise: 1_415_882 });
    expect(res.body.data.packs[0]).toMatchObject({ credits: 25, perCreditPaise: 5996 });
  });

  describe('buying a plan', () => {
    let first: Awaited<ReturnType<typeof order>>;

    it('quotes IGST for a buyer in another state and creates a Razorpay order', async () => {
      first = await order(tokens.seller, 'PLAN', 'silver');
      expect(first.amountPaise).toBe(1_415_882);
      expect(first.quote).toMatchObject({ action: 'new', igstPaise: 215_982, cgstPaise: 0 });
      expect(ctx.razorpay.orders.get(first.razorpayOrderId)?.amount).toBe(1_415_882);
    });

    it('rejects forged checkout signatures and never fulfils on the browser’s word', async () => {
      const bad = await http()
        .post(`/api/v1/payments/${first.paymentId}/verify`)
        .set(bearer(tokens.seller))
        .send({
          razorpayOrderId: first.razorpayOrderId,
          razorpayPaymentId: 'pay_forged1',
          razorpaySignature: 'a'.repeat(64),
        })
        .expect(400);
      expect(bad.body.error.code).toBe('PAYMENT_SIGNATURE_INVALID');

      const payment = ctx.razorpay.pay(first.razorpayOrderId);
      const ok = await http()
        .post(`/api/v1/payments/${first.paymentId}/verify`)
        .set(bearer(tokens.seller))
        .send(ctx.razorpay.checkoutResult(first.razorpayOrderId, payment.id))
        .expect(200);
      // Signature fine, but Razorpay has not confirmed yet: still waiting for the webhook.
      expect(ok.body.data.status).toBe('CREATED');
      expect(await balance(tokens.seller)).toBe(0);
    });

    it('rejects webhooks with a bad signature', async () => {
      const hook = ctx.razorpay.webhook('payment.captured', {});
      await http()
        .post('/api/v1/payments/webhooks/razorpay')
        .set({ ...hook.headers, 'x-razorpay-signature': 'b'.repeat(64) })
        .send(hook.body)
        .expect(400);
    });

    it('fulfils on the webhook exactly once', async () => {
      const payment = [...ctx.razorpay.payments.values()].find(
        (p) => p.order_id === first.razorpayOrderId,
      )!;
      const hook = ctx.razorpay.webhook(
        'payment.captured',
        { payment: { entity: payment } },
        'evt_1',
      );
      await http()
        .post('/api/v1/payments/webhooks/razorpay')
        .set(hook.headers)
        .send(hook.body)
        .expect(200);
      // Same delivery again, and a different event about the same payment.
      const again = await http()
        .post('/api/v1/payments/webhooks/razorpay')
        .set(hook.headers)
        .send(hook.body)
        .expect(200);
      expect(again.body.data.status).toBe('duplicate');
      const orderPaid = ctx.razorpay.webhook(
        'order.paid',
        { payment: { entity: payment } },
        'evt_2',
      );
      await http()
        .post('/api/v1/payments/webhooks/razorpay')
        .set(orderPaid.headers)
        .send(orderPaid.body)
        .expect(200);

      expect(await ctx.prisma.subscription.count({ where: { companyId: ids.company } })).toBe(1);
      const invoices = await ctx.prisma.invoice.findMany({ where: { companyId: ids.company } });
      expect(invoices).toHaveLength(1);
      expect(invoices[0]).toMatchObject({
        number: `DM/${fy}/00001`,
        placeOfSupply: '32-Kerala',
        igstPaise: 215_982,
        totalPaise: 1_415_882,
      });
      expect(ctx.jobs.jobs.filter((j) => j.name === 'billing.invoice-email')).toHaveLength(1);

      const status = await http()
        .get(`/api/v1/payments/${first.paymentId}`)
        .set(bearer(tokens.seller))
        .expect(200);
      expect(status.body.data).toMatchObject({ status: 'PAID', invoiceId: invoices[0]!.id });

      const billing = await http()
        .get('/api/v1/seller/billing')
        .set(bearer(tokens.seller))
        .expect(200);
      expect(billing.body.data).toMatchObject({
        plan: { code: 'silver' },
        // Plan credits arrive monthly (ADR-0015): 300 a year = 25 now.
        credits: { balance: 25, next: { amount: 25 } },
        usage: { products: { limit: 200 } },
      });
      expect(billing.body.data.plan).toMatchObject({ creditsPerMonth: 25, tier: 1 });
      expect(billing.body.data.subscription.daysLeft).toBe(365);
      const company = await ctx.prisma.company.findUniqueOrThrow({ where: { id: ids.company } });
      expect(company.isPremium).toBe(true);
    });

    it('serves the invoice as a PDF to its owner only', async () => {
      const invoice = await ctx.prisma.invoice.findFirstOrThrow({
        where: { companyId: ids.company },
      });
      const res = await http()
        .get(`/api/v1/seller/invoices/${invoice.id}/pdf`)
        .set(bearer(tokens.seller))
        .buffer(true)
        .parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      await http()
        .get(`/api/v1/seller/invoices/${invoice.id}/pdf`)
        .set(bearer(tokens.free))
        .expect(404);
    });

    it('credits unused days on an upgrade and refuses downgrades', async () => {
      const upgrade = await order(tokens.seller, 'PLAN', 'gold');
      expect(upgrade.quote.action).toBe('upgrade');
      expect(upgrade.quote.adjustmentPaise).toBeGreaterThan(1_190_000); // ~365 unused days
      await payByWebhook(upgrade.razorpayOrderId);

      const subs = await ctx.prisma.subscription.findMany({
        where: { companyId: ids.company },
        include: { plan: true },
        orderBy: { createdAt: 'asc' },
      });
      expect(subs.map((s) => [s.plan.code, s.status])).toEqual([
        ['silver', 'UPGRADED'],
        ['gold', 'ACTIVE'],
      ]);
      // Silver's unspent credits went with it; Gold's arrived.
      expect(await balance(tokens.seller)).toBe(75); // Gold's first month (900 a year)

      const down = await http()
        .post('/api/v1/payments/orders')
        .set(bearer(tokens.seller))
        .send({ kind: 'PLAN', code: 'silver' })
        .expect(409);
      expect(down.body.error.code).toBe('PLAN_DOWNGRADE_NOT_ALLOWED');

      const renew = await order(tokens.seller, 'PLAN', 'gold');
      expect(renew.quote.action).toBe('renew');
    });
  });

  describe('limits and credits on the free plan', () => {
    it('enforces the product limit', async () => {
      const product = {
        name: 'Corrugated Box 5 Ply',
        categoryId: ids.category,
        publish: false,
      };
      await http()
        .post('/api/v1/seller/products')
        .set(bearer(tokens.free))
        .send(product)
        .expect(201);
      const res = await http()
        .post('/api/v1/seller/products')
        .set(bearer(tokens.free))
        .send({ ...product, name: 'Corrugated Box 7 Ply' })
        .expect(403);
      expect(res.body.error.code).toBe('PRODUCT_LIMIT_REACHED');
    });

    it('needs a credit to unlock a buy lead, and a pack provides it', async () => {
      const denied = await http()
        .post(`/api/v1/buy-leads/${ids.requirement}/unlock`)
        .set(bearer(tokens.free))
        .expect(402);
      expect(denied.body.error.code).toBe('INSUFFICIENT_CREDITS');

      const pack = await order(tokens.free, 'CREDIT_PACK', 'credits-25');
      // Same state as our GSTIN (Karnataka): CGST + SGST.
      expect(pack.quote).toMatchObject({ cgstPaise: 13_491, sgstPaise: 13_491, igstPaise: 0 });
      await payByWebhook(pack.razorpayOrderId);
      expect(await balance(tokens.free)).toBe(25);

      const unlocked = await http()
        .post(`/api/v1/buy-leads/${ids.requirement}/unlock`)
        .set(bearer(tokens.free))
        .expect(200);
      expect(unlocked.body.data.contact.email).toBe('buyer@e2e.example');
      // Viewing again is free.
      await http()
        .post(`/api/v1/buy-leads/${ids.requirement}/unlock`)
        .set(bearer(tokens.free))
        .expect(200);
      expect(await balance(tokens.free)).toBe(24);

      const history = await http()
        .get('/api/v1/seller/credits')
        .set(bearer(tokens.free))
        .expect(200);
      expect(history.body.data[0]).toMatchObject({
        amount: -1,
        reason: 'UNLOCK',
        requirement: { id: ids.requirement },
      });
    });

    it('confirms with Razorpay directly when the webhook is late', async () => {
      const pack = await order(tokens.free, 'CREDIT_PACK', 'credits-25');
      const payment = ctx.razorpay.pay(pack.razorpayOrderId);
      await http()
        .post(`/api/v1/payments/${pack.paymentId}/verify`)
        .set(bearer(tokens.free))
        .send(ctx.razorpay.checkoutResult(pack.razorpayOrderId, payment.id))
        .expect(200);
      await ctx.prisma.payment.update({
        where: { id: pack.paymentId },
        data: { checkoutReturnedAt: new Date(Date.now() - 30_000) },
      });
      const res = await http()
        .get(`/api/v1/payments/${pack.paymentId}`)
        .set(bearer(tokens.free))
        .expect(200);
      expect(res.body.data.status).toBe('PAID');
      expect(await balance(tokens.free)).toBe(49);
    });

    it('records failed payments and never fulfils a wrong amount', async () => {
      const failed = await order(tokens.free, 'CREDIT_PACK', 'credits-25');
      const declined = ctx.razorpay.pay(failed.razorpayOrderId, 'failed');
      const hook = ctx.razorpay.webhook('payment.failed', { payment: { entity: declined } });
      await http()
        .post('/api/v1/payments/webhooks/razorpay')
        .set(hook.headers)
        .send(hook.body)
        .expect(200);
      const row = await ctx.prisma.payment.findUniqueOrThrow({ where: { id: failed.paymentId } });
      expect(row).toMatchObject({ status: 'FAILED', failureReason: 'Payment declined by bank' });

      const short = await order(tokens.free, 'CREDIT_PACK', 'credits-25');
      const tampered = ctx.razorpay.pay(short.razorpayOrderId, 'captured', 100);
      const shortHook = ctx.razorpay.webhook('payment.captured', { payment: { entity: tampered } });
      await http()
        .post('/api/v1/payments/webhooks/razorpay')
        .set(shortHook.headers)
        .send(shortHook.body)
        .expect(200);
      const shortRow = await ctx.prisma.payment.findUniqueOrThrow({
        where: { id: short.paymentId },
      });
      expect(shortRow.status).toBe('CREATED');
      expect(shortRow.failureReason).toContain('Amount mismatch');
      expect(await balance(tokens.free)).toBe(49);
    });
  });

  describe('admin', () => {
    it('refunds a pack in full: money back, credit note, unspent credits removed', async () => {
      const pack = await ctx.prisma.payment.findFirstOrThrow({
        where: { companyId: ids.freeCompany, kind: 'CREDIT_PACK', status: 'PAID' },
        orderBy: { createdAt: 'asc' },
      });
      ctx.razorpay.refundStatus = 'processed';
      const res = await http()
        .post(`/api/v1/admin/payments/${pack.id}/refund`)
        .set(bearer(tokens.admin))
        .send({ reason: 'Bought by mistake' })
        .expect(200);
      expect(res.body.data).toMatchObject({ status: 'REFUNDED', refundablePaise: 0 });
      expect(res.body.data.invoices.map((i: { type: string }) => i.type)).toEqual([
        'INVOICE',
        'CREDIT_NOTE',
      ]);
      expect(res.body.data.invoices[1].number).toBe(`CN/${fy}/00001`);
      // The first pack had 1 credit spent: 24 of its 25 are removed; the second pack stays.
      expect(await balance(tokens.free)).toBe(25);

      await http()
        .post(`/api/v1/admin/payments/${pack.id}/refund`)
        .set(bearer(tokens.admin))
        .send({ reason: 'Again' })
        .expect(409);
    });

    it('applies partial refunds when Razorpay reports them processed', async () => {
      const plan = await ctx.prisma.payment.findFirstOrThrow({
        where: { companyId: ids.company, status: 'PAID' },
        orderBy: { createdAt: 'desc' },
      });
      ctx.razorpay.refundStatus = 'pending';
      const pending = await http()
        .post(`/api/v1/admin/payments/${plan.id}/refund`)
        .set(bearer(tokens.admin))
        .send({ amountPaise: 100_000, reason: 'Goodwill for downtime' })
        .expect(200);
      expect(pending.body.data.status).toBe('PAID');
      const remote = ctx.razorpay.refunds.at(-1)!;
      const hook = ctx.razorpay.webhook('refund.processed', {
        refund: { entity: { ...remote, status: 'processed' } },
      });
      await http()
        .post('/api/v1/payments/webhooks/razorpay')
        .set(hook.headers)
        .send(hook.body)
        .expect(200);
      const after = await http()
        .get(`/api/v1/admin/payments/${plan.id}`)
        .set(bearer(tokens.admin))
        .expect(200);
      expect(after.body.data).toMatchObject({
        status: 'PARTIALLY_REFUNDED',
        refundedPaise: 100_000,
      });
      // Partial refunds keep the plan.
      expect(await balance(tokens.seller)).toBe(75);
    });

    it('grants and removes credits with an audit trail, never below zero', async () => {
      const granted = await http()
        .post(`/api/v1/admin/companies/${ids.freeCompany}/credits`)
        .set(bearer(tokens.admin))
        .send({ amount: 10, reason: 'Launch promotion' })
        .expect(200);
      expect(granted.body.data.balance).toBe(35);
      const tooMany = await http()
        .post(`/api/v1/admin/companies/${ids.freeCompany}/credits`)
        .set(bearer(tokens.admin))
        .send({ amount: -100, reason: 'Correction' })
        .expect(402);
      expect(tooMany.body.error.code).toBe('INSUFFICIENT_CREDITS');
      const log = await http()
        .get(`/api/v1/admin/activity?entityType=company&entityId=${ids.freeCompany}`)
        .set(bearer(tokens.admin))
        .expect(200);
      expect(log.body.data[0]).toMatchObject({
        action: 'credits.grant',
        reason: 'Launch promotion',
      });
    });

    it('keeps the free plan free and lists payments for admins only', async () => {
      const plans = await http().get('/api/v1/admin/plans').set(bearer(tokens.admin)).expect(200);
      const free = plans.body.data.find((p: { code: string }) => p.code === 'free');
      await http()
        .patch(`/api/v1/admin/plans/${free.id}`)
        .set(bearer(tokens.admin))
        .send({ pricePaise: 100 })
        .expect(400);
      const list = await http()
        .get('/api/v1/admin/payments?status=FAILED')
        .set(bearer(tokens.admin))
        .expect(200);
      expect(list.body.data).toHaveLength(1);
      await http().get('/api/v1/admin/payments').set(bearer(tokens.seller)).expect(403);
    });
  });

  describe('plan visibility (ADR-0015)', () => {
    const ids2 = { gold: '', free: '', platinum: '', platinumCompany: '' };

    beforeAll(async () => {
      const p = ctx.prisma;
      const product = (companyId: string, slug: string) =>
        p.product.create({
          data: {
            companyId,
            categoryId: ids.category,
            name: 'Black Pepper Bold 550 GL',
            slug,
            status: 'ACTIVE',
            publishedAt: new Date(),
          },
        });
      ids2.gold = (await product(ids.company, 'black-pepper-gold')).id;
      ids2.free = (await product(ids.freeCompany, 'black-pepper-free')).id;
      const platinum = await p.company.create({
        data: {
          owner: { create: { email: 'owner@platinum.example', name: 'Isha Jain', role: 'SELLER' } },
          name: 'Jaipur Gems House',
          slug: 'jaipur-gems-house',
          businessType: 'MANUFACTURER',
          city: 'Jaipur',
          state: 'Rajasthan',
          status: 'APPROVED',
          logo: 'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg',
          planTier: 3,
          planName: 'Platinum',
        },
      });
      ids2.platinumCompany = platinum.id;
      ids2.platinum = (await product(platinum.id, 'black-pepper-platinum')).id;
      // Other suites share Redis: start from a fresh homepage.
      await ctx.app.get(RedisService).client.del('cache:home:v1');
    });

    it('keeps the company plan in sync and shows plan badges on cards', async () => {
      const company = await ctx.prisma.company.findUniqueOrThrow({ where: { id: ids.company } });
      expect(company).toMatchObject({ planTier: 2, planName: 'Gold', isPremium: true });

      const res = await http().get('/api/v1/products?q=black%20pepper&limit=10').expect(200);
      const byId = new Map(
        res.body.data.map((card: { id: string; company: { plan: unknown } }) => [card.id, card]),
      );
      expect((byId.get(ids2.gold) as { company: { plan: unknown } }).company.plan).toEqual({
        tier: 2,
        name: 'Gold',
      });
      expect((byId.get(ids2.free) as { company: { plan: unknown } }).company.plan).toBeNull();
    });

    it('boosts Gold and Platinum sellers in search for an equal match', async () => {
      const res = await http().get('/api/v1/products?q=black%20pepper%20bold&limit=10').expect(200);
      const order = res.body.data.map((card: { id: string }) => card.id);
      expect(order.indexOf(ids2.platinum)).toBeLessThan(order.indexOf(ids2.gold));
      expect(order.indexOf(ids2.gold)).toBeLessThan(order.indexOf(ids2.free));
    });

    it('fills homepage Featured Products from Gold+ sellers and Premium Brands from Platinum', async () => {
      const home = await http().get('/api/v1/home').expect(200);
      const featured = home.body.data.featuredProducts.map((card: { id: string }) => card.id);
      expect(featured).toEqual(expect.arrayContaining([ids2.platinum, ids2.gold]));
      expect(featured).not.toContain(ids2.free);
      expect(featured.indexOf(ids2.platinum)).toBeLessThan(featured.indexOf(ids2.gold));
      expect(home.body.data.brands[0]).toMatchObject({
        id: ids2.platinumCompany,
        name: 'Jaipur Gems House',
        href: '/company/jaipur-gems-house',
      });
    });

    it('shows the next monthly credit instalment', async () => {
      const billing = await http()
        .get('/api/v1/seller/billing')
        .set(bearer(tokens.seller))
        .expect(200);
      expect(billing.body.data.credits.next).toMatchObject({ amount: 75 });
      expect(new Date(billing.body.data.credits.next.at).getTime()).toBeGreaterThan(Date.now());
      const grants = await ctx.prisma.creditTransaction.findMany({
        where: { companyId: ids.company, reason: 'PLAN_GRANT', remaining: { gt: 0 } },
      });
      expect(grants.map((g) => g.instalment)).toEqual([1]);
    });
  });
});
