import type { CrmDashboard, CrmLeadRow } from '@digimart/shared';
import request from 'supertest';
import { createTestApp, resetDatabase, type TestContext } from './utils';

/**
 * Smart TeleCRM dashboard and lead table (ADR-0028), against real PostgreSQL + Redis: access
 * rules (admin, CRM staff, everyone else), a telecaller seeing only their own leads, the views
 * behind the dashboard cards, the Call First order with reasons, and dashboard numbers that match
 * the database.
 */
describe('Smart TeleCRM API (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const tokens = { admin: '', manager: '', caller: '', otherCaller: '', viewer: '', buyer: '' };
  const ids = { caller: '', otherCaller: '' };

  async function signIn(email: string): Promise<string> {
    await http().post('/api/v1/auth/otp/request').send({ email }).expect(202);
    const res = await http()
      .post('/api/v1/auth/otp/verify')
      .send({ email, code: ctx.mail.lastCodeFor(email) })
      .expect(200);
    return (res.body as { data: { accessToken: string } }).data.accessToken;
  }

  const leads = async (token: string, query = '') =>
    (await http().get(`/api/v1/admin/crm/leads${query}`).set(bearer(token)).expect(200)).body as {
      data: CrmLeadRow[];
      meta: { total: number };
    };
  const names = (rows: CrmLeadRow[]) => rows.map((r) => r.name);

  let n = 0;
  const makeLead = async (
    name: string,
    data: {
      temperature?: 'UNSCORED' | 'COLD' | 'WARM' | 'HOT' | 'SUPER_HOT';
      score?: number;
      status?: 'NEW' | 'CONVERTED' | 'LOST';
      assignedToId?: string | null;
      tags?: { tag: string; reason: string }[];
      firstContactAt?: Date | null;
      followUps?: { kind: 'FIRST_CONTACT' | 'FOLLOW_UP' | 'CALLBACK'; dueAt: Date }[];
      doNotContact?: boolean;
      registeredAt?: Date;
    } = {},
  ) => {
    n += 1;
    const user = await ctx.prisma.user.create({
      data: { email: `${name.toLowerCase().replace(/\W+/g, '.')}.${n}@lead.example`, name },
    });
    return ctx.prisma.crmLead.create({
      data: {
        userId: user.id,
        email: user.email,
        name,
        phone: '+919000000000',
        registeredAt: data.registeredAt ?? new Date(),
        temperature: data.temperature ?? 'COLD',
        score: data.score ?? 10,
        status: data.status ?? 'NEW',
        assignedToId: data.assignedToId ?? null,
        firstContactAt: data.firstContactAt === undefined ? new Date() : data.firstContactAt,
        doNotContact: data.doNotContact ?? false,
        convertedAt: data.status === 'CONVERTED' ? new Date() : null,
        tags: { create: data.tags ?? [] },
        followUps: { create: data.followUps ?? [] },
      },
    });
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    await resetDatabase(ctx.prisma);
    const p = ctx.prisma;
    await p.user.create({
      data: { email: 'admin@e2e.example', name: 'Asha Admin', role: 'ADMIN' },
    });
    const staff = async (
      email: string,
      name: string,
      role: 'SALES_MANAGER' | 'TELECALLER' | 'VIEWER',
    ) => {
      const user = await p.user.create({ data: { email, name } });
      await p.crmStaff.create({ data: { userId: user.id, role } });
      return user.id;
    };
    await staff('manager@e2e.example', 'Meera Manager', 'SALES_MANAGER');
    ids.caller = await staff('caller@e2e.example', 'Asha Caller', 'TELECALLER');
    ids.otherCaller = await staff('other@e2e.example', 'Ravi Caller', 'TELECALLER');
    await staff('viewer@e2e.example', 'Vik Viewer', 'VIEWER');
    await p.user.create({ data: { email: 'buyer@e2e.example', name: 'Plain Buyer' } });

    tokens.admin = await signIn('admin@e2e.example');
    tokens.manager = await signIn('manager@e2e.example');
    tokens.caller = await signIn('caller@e2e.example');
    tokens.otherCaller = await signIn('other@e2e.example');
    tokens.viewer = await signIn('viewer@e2e.example');
    tokens.buyer = await signIn('buyer@e2e.example');

    const hour = 3600 * 1000;
    await makeLead('Overdue Callback', {
      temperature: 'COLD',
      assignedToId: ids.caller,
      followUps: [{ kind: 'CALLBACK', dueAt: new Date(Date.now() - 2 * hour) }],
    });
    await makeLead('Fresh Registration', {
      temperature: 'HOT',
      score: 60,
      assignedToId: ids.caller,
      firstContactAt: null,
      tags: [{ tag: 'NEW_REGISTRATION', reason: 'Registered today, not contacted yet' }],
    });
    await makeLead('Abandoned Checkout', {
      temperature: 'SUPER_HOT',
      score: 120,
      assignedToId: ids.otherCaller,
      tags: [{ tag: 'CHECKOUT_ABANDONED', reason: 'Started checkout and did not pay' }],
    });
    await makeLead('Super Hot Buyer', {
      temperature: 'SUPER_HOT',
      score: 150,
      assignedToId: ids.caller,
    });
    await makeLead('Warm Prospect', { temperature: 'WARM', score: 30, assignedToId: null });
    await makeLead('Cold Contact', { temperature: 'COLD', score: 5 });
    await makeLead('Already Converted', {
      temperature: 'SUPER_HOT',
      score: 200,
      status: 'CONVERTED',
      assignedToId: ids.caller,
    });
    await makeLead('Do Not Call', { temperature: 'HOT', score: 90, doNotContact: true });
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('lets admins and every CRM role in, and keeps everyone else out', async () => {
    for (const token of [tokens.admin, tokens.manager, tokens.caller, tokens.viewer]) {
      await http().get('/api/v1/admin/crm/me').set(bearer(token)).expect(200);
    }
    await http().get('/api/v1/admin/crm/me').set(bearer(tokens.buyer)).expect(403);
    await http().get('/api/v1/admin/crm/dashboard').set(bearer(tokens.buyer)).expect(403);
    await http().get('/api/v1/admin/crm/leads').set(bearer(tokens.buyer)).expect(403);
    await http().get('/api/v1/admin/crm/leads').expect(401);

    const me = await http().get('/api/v1/admin/crm/me').set(bearer(tokens.caller)).expect(200);
    expect(me.body.data).toEqual({ role: 'TELECALLER', scope: 'OWN' });
    const boss = await http().get('/api/v1/admin/crm/me').set(bearer(tokens.manager)).expect(200);
    expect(boss.body.data).toEqual({ role: 'SALES_MANAGER', scope: 'ALL' });
  });

  it('removes access at once when a team member is deactivated', async () => {
    await ctx.prisma.crmStaff.update({
      where: { userId: ids.otherCaller },
      data: { isActive: false },
    });
    await http().get('/api/v1/admin/crm/leads').set(bearer(tokens.otherCaller)).expect(403);
    await ctx.prisma.crmStaff.update({
      where: { userId: ids.otherCaller },
      data: { isActive: true },
    });
    await http().get('/api/v1/admin/crm/leads').set(bearer(tokens.otherCaller)).expect(200);
  });

  it('shows a telecaller only their own leads, whatever filters they send', async () => {
    const mine = await leads(tokens.caller);
    expect(names(mine.data).sort()).toEqual(
      ['Already Converted', 'Fresh Registration', 'Overdue Callback', 'Super Hot Buyer'].sort(),
    );
    const sneaky = await leads(tokens.caller, `?assignedToId=${ids.otherCaller}`);
    expect(names(sneaky.data)).not.toContain('Abandoned Checkout');
    expect((await leads(tokens.caller, '?q=Abandoned')).data).toHaveLength(0);

    const everything = await leads(tokens.manager);
    expect(everything.meta.total).toBe(8);
    expect((await leads(tokens.viewer)).meta.total).toBe(8);
  });

  it('filters by the views behind the dashboard cards', async () => {
    expect(names((await leads(tokens.admin, '?view=super_hot')).data).sort()).toEqual(
      ['Abandoned Checkout', 'Already Converted', 'Super Hot Buyer'].sort(),
    );
    expect(names((await leads(tokens.admin, '?view=warm')).data)).toEqual(['Warm Prospect']);
    expect(names((await leads(tokens.admin, '?view=new_registrations')).data)).toEqual([
      'Fresh Registration',
    ]);
    expect(names((await leads(tokens.admin, '?view=checkout_abandoned')).data)).toEqual([
      'Abandoned Checkout',
    ]);
    expect(names((await leads(tokens.admin, '?view=converted')).data)).toEqual([
      'Already Converted',
    ]);
    expect(names((await leads(tokens.admin, '?view=overdue_followups')).data)).toEqual([
      'Overdue Callback',
    ]);
    expect(names((await leads(tokens.admin, '?view=unassigned')).data).sort()).toEqual(
      ['Cold Contact', 'Do Not Call', 'Warm Prospect'].sort(),
    );
    const mine = await leads(tokens.manager, '?view=mine');
    expect(mine.data).toHaveLength(0);
  });

  it('searches, filters and sorts', async () => {
    expect(names((await leads(tokens.admin, '?q=prospect')).data)).toEqual(['Warm Prospect']);
    expect((await leads(tokens.admin, '?temperature=HOT')).meta.total).toBe(2);
    expect((await leads(tokens.admin, '?status=CONVERTED')).meta.total).toBe(1);
    const sorted = await leads(tokens.admin, '?sort=score');
    expect(sorted.data[0]?.name).toBe('Already Converted');
    expect(sorted.data.map((r) => r.score)).toEqual(
      [...sorted.data.map((r) => r.score)].sort((a, b) => b - a),
    );
    const page = await leads(tokens.admin, '?limit=3&sort=score');
    expect(page.data).toHaveLength(3);
    expect(page.meta.total).toBe(8);
  });

  it('orders Call First by the brief and explains each lead', async () => {
    const queue = await leads(tokens.admin, '?view=call_first');
    expect(names(queue.data)).toEqual([
      'Overdue Callback',
      'Fresh Registration',
      'Abandoned Checkout',
      'Super Hot Buyer',
      'Warm Prospect',
      'Cold Contact',
    ]);
    expect(queue.data.map((r) => r.priority)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(queue.data[0]?.reason).toMatch(/call back.*overdue/i);
    expect(queue.data[1]?.reason).toMatch(/not contacted/);
    // Closed and do-not-contact leads are never queued.
    expect(names(queue.data)).not.toContain('Already Converted');
    expect(names(queue.data)).not.toContain('Do Not Call');

    const own = await leads(tokens.caller, '?view=call_first');
    expect(names(own.data)).toEqual(['Overdue Callback', 'Fresh Registration', 'Super Hot Buyer']);
  });

  it('shows the hot reason and intent tags on each row', async () => {
    const row = (await leads(tokens.admin, '?q=Fresh')).data[0];
    expect(row?.tags[0]).toEqual(
      expect.objectContaining({ tag: 'NEW_REGISTRATION', label: 'New registration' }),
    );
    expect(row?.reason).toBe('Registered today, not contacted yet');
    expect(row?.assignedTo?.name).toBe('Asha Caller');
  });

  it('builds the dashboard from the real tables', async () => {
    const seller = await ctx.prisma.company.create({
      data: {
        owner: { create: { email: 'seller@e2e.example', name: 'Seller', role: 'SELLER' } },
        name: 'Kerala Spice Traders',
        slug: 'kerala-spice',
        businessType: 'EXPORTER',
        city: 'Kochi',
        state: 'Kerala',
        status: 'APPROVED',
      },
    });
    const plan = await ctx.prisma.plan.create({
      data: { code: 'gold', name: 'Gold', pricePaise: 100000, productLimit: 50 },
    });
    await ctx.prisma.payment.create({
      data: {
        companyId: seller.id,
        userId: seller.ownerId,
        kind: 'PLAN',
        planId: plan.id,
        description: 'Gold',
        listPricePaise: 100000,
        taxablePaise: 100000,
        gstPaise: 18000,
        amountPaise: 118000,
        razorpayOrderId: 'order_dash',
        razorpayPaymentId: 'pay_dash',
        status: 'PAID',
        paidAt: new Date(),
      },
    });
    // A created-but-unpaid order is not a sale.
    await ctx.prisma.payment.create({
      data: {
        companyId: seller.id,
        userId: seller.ownerId,
        kind: 'PLAN',
        planId: plan.id,
        description: 'Gold',
        listPricePaise: 100000,
        taxablePaise: 100000,
        gstPaise: 18000,
        amountPaise: 118000,
        razorpayOrderId: 'order_unpaid',
      },
    });

    const res = await http()
      .get('/api/v1/admin/crm/dashboard')
      .set(bearer(tokens.admin))
      .expect(200);
    const d = res.body.data as CrmDashboard;
    expect(d.scope).toBe('ALL');
    // Admins are not on the calling team: no personal day.
    expect(d.me).toBeNull();
    expect(d.totals.leads).toBe(await ctx.prisma.crmLead.count());
    expect(d.totals.newToday).toBe(8);
    expect(d.totals.converted).toBe(1);
    expect(d.totals.conversionRate).toBe(12.5);
    expect(d.totals.unassigned).toBe(3);
    expect(d.temperatures).toEqual({ superHot: 3, hot: 2, warm: 1, cold: 2, unscored: 0 });
    expect(d.intent).toEqual({
      membershipInterested: 0,
      checkoutAbandoned: 1,
      paymentFailed: 0,
      callFirst: 6,
    });
    expect(d.followUps.overdue).toBe(1);
    expect(d.sales).toEqual({ count: 1, amountPaise: 118000 });
    expect(d.charts.registrations).toHaveLength(30);
    expect(d.charts.registrations.reduce((sum, p) => sum + p.count, 0)).toBe(8);
    expect(d.charts.salesPaise.reduce((sum, p) => sum + p.count, 0)).toBe(118000);

    const caller = d.executives.find((e) => e.id === ids.caller);
    expect(caller).toEqual(
      expect.objectContaining({ assigned: 4, open: 3, converted: 1, overdue: 1 }),
    );
    // Viewers are not executives.
    expect(d.executives.map((e) => e.role)).not.toContain('VIEWER');
  });

  it('gives a telecaller a dashboard of only their own numbers and no company revenue', async () => {
    const res = await http()
      .get('/api/v1/admin/crm/dashboard')
      .set(bearer(tokens.caller))
      .expect(200);
    const d = res.body.data as CrmDashboard;
    expect(d.scope).toBe('OWN');
    expect(d.totals.leads).toBe(4);
    expect(d.temperatures.superHot).toBe(2);
    expect(d.sales).toEqual({ count: 0, amountPaise: 0 });
    expect(d.executives).toHaveLength(1);
    expect(d.executives[0]?.id).toBe(ids.caller);
    // "My day": calls against the daily target, and leads nobody has spoken to yet.
    expect(d.me).toEqual({
      callsToday: 0,
      callsThisWeek: 0,
      dailyCallTarget: 40,
      toContact: 1, // the fresh registration
      assignedToday: 0,
    });
    await ctx.prisma.crmCallLog.createMany({
      data: [
        {
          leadId: (
            await ctx.prisma.crmLead.findFirstOrThrow({ where: { name: 'Super Hot Buyer' } })
          ).id,
          callerId: ids.caller,
          outcome: 'CONNECTED',
          calledAt: new Date(),
        },
        {
          leadId: (
            await ctx.prisma.crmLead.findFirstOrThrow({ where: { name: 'Super Hot Buyer' } })
          ).id,
          callerId: ids.caller,
          outcome: 'NO_ANSWER',
          calledAt: new Date(Date.now() - 3 * 24 * 3600 * 1000),
        },
        {
          leadId: (
            await ctx.prisma.crmLead.findFirstOrThrow({ where: { name: 'Super Hot Buyer' } })
          ).id,
          callerId: ids.otherCaller,
          outcome: 'CONNECTED',
          calledAt: new Date(),
        },
      ],
    });
    const after = await http()
      .get('/api/v1/admin/crm/dashboard')
      .set(bearer(tokens.caller))
      .expect(200);
    // Only their own calls count: one today, two in the last 7 days.
    expect((after.body.data as CrmDashboard).me).toEqual(
      expect.objectContaining({ callsToday: 1, callsThisWeek: 2 }),
    );
  });
});
