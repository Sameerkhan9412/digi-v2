import type {
  CrmCall,
  CrmCallRow,
  CrmFollowUpRow,
  CrmLeadDetail,
  CrmLeadRow,
  CrmTeamMember,
} from '@digimart/shared';
import request from 'supertest';
import { createTestApp, resetDatabase, type TestContext } from './utils';

/**
 * Smart TeleCRM workflow (ADR-0029) against real PostgreSQL: the customer 360 view, call
 * outcomes and their effect on the lead, follow-ups and callbacks, notes and status, manual and
 * automatic assignment, calling history, and team management with its permissions.
 */
describe('Smart TeleCRM workflow (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const API = '/api/v1/admin/crm';
  const tokens = { admin: '', manager: '', caller: '', other: '', viewer: '', buyer: '' };
  const ids = { caller: '', other: '', viewer: '', manager: '', buyerUser: '' };
  const hour = 3600 * 1000;
  const inHours = (h: number) => new Date(Date.now() + h * hour).toISOString();

  async function signIn(email: string): Promise<string> {
    await http().post('/api/v1/auth/otp/request').send({ email }).expect(202);
    const res = await http()
      .post('/api/v1/auth/otp/verify')
      .send({ email, code: ctx.mail.lastCodeFor(email) })
      .expect(200);
    return (res.body as { data: { accessToken: string } }).data.accessToken;
  }
  const get = async <T>(path: string, token: string, status = 200) =>
    (await http().get(`${API}${path}`).set(bearer(token)).expect(status)).body as {
      data: T;
      meta: { total: number };
    };
  const post = (path: string, token: string, body: object) =>
    http().post(`${API}${path}`).set(bearer(token)).send(body);
  const patch = (path: string, token: string, body: object) =>
    http().patch(`${API}${path}`).set(bearer(token)).send(body);

  let n = 0;
  const makeLead = async (
    name: string,
    data: { assignedToId?: string | null; newReg?: boolean; phone?: string } = {},
  ) => {
    n += 1;
    const user = await ctx.prisma.user.create({
      data: { email: `${name.toLowerCase().replace(/\W+/g, '.')}.${n}@wf.example`, name },
    });
    const lead = await ctx.prisma.crmLead.create({
      data: {
        userId: user.id,
        email: user.email,
        name,
        phone: data.phone ?? '+919811100000',
        registeredAt: new Date(),
        temperature: 'HOT',
        score: 60,
        assignedToId: data.assignedToId ?? null,
        tags: data.newReg
          ? { create: [{ tag: 'NEW_REGISTRATION', reason: 'Registered, not contacted' }] }
          : undefined,
        followUps: data.newReg
          ? {
              create: [
                {
                  kind: 'FIRST_CONTACT',
                  dueAt: new Date(Date.now() + 4 * hour),
                  assigneeId: data.assignedToId ?? null,
                },
              ],
            }
          : undefined,
      },
    });
    return lead;
  };
  const row = async (token: string, leadId: string) =>
    (await get<CrmLeadDetail>(`/leads/${leadId}`, token)).data;

  beforeAll(async () => {
    ctx = await createTestApp();
    await resetDatabase(ctx.prisma);
    const p = ctx.prisma;
    await p.user.create({ data: { email: 'admin@wf.example', name: 'Asha Admin', role: 'ADMIN' } });
    const staff = async (
      email: string,
      name: string,
      role: 'SALES_MANAGER' | 'TELECALLER' | 'VIEWER',
    ) => {
      const user = await p.user.create({ data: { email, name } });
      await p.crmStaff.create({ data: { userId: user.id, role } });
      return user.id;
    };
    ids.manager = await staff('manager@wf.example', 'Meera Manager', 'SALES_MANAGER');
    ids.caller = await staff('caller@wf.example', 'Asha Caller', 'TELECALLER');
    ids.other = await staff('other@wf.example', 'Ravi Caller', 'TELECALLER');
    ids.viewer = await staff('viewer@wf.example', 'Vik Viewer', 'VIEWER');
    ids.buyerUser = (
      await p.user.create({ data: { email: 'plain@wf.example', name: 'Plain Person' } })
    ).id;
    for (const [key, email] of Object.entries({
      admin: 'admin@wf.example',
      manager: 'manager@wf.example',
      caller: 'caller@wf.example',
      other: 'other@wf.example',
      viewer: 'viewer@wf.example',
      buyer: 'plain@wf.example',
    })) {
      tokens[key as keyof typeof tokens] = await signIn(email);
    }
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('shows the customer 360 from live portal data, without private message text', async () => {
    const seller = await ctx.prisma.company.create({
      data: {
        owner: {
          create: {
            email: 'seller@wf.example',
            name: 'Ravi Seller',
            role: 'SELLER',
            emailVerified: new Date(),
          },
        },
        name: 'Kerala Spice Traders',
        slug: 'kerala-spice',
        businessType: 'EXPORTER',
        city: 'Kochi',
        state: 'Kerala',
        status: 'APPROVED',
      },
    });
    const category = await ctx.prisma.category.create({ data: { name: 'Spices', slug: 'spices' } });
    await ctx.prisma.product.create({
      data: {
        companyId: seller.id,
        categoryId: category.id,
        name: 'Black Pepper',
        slug: 'black-pepper',
        status: 'ACTIVE',
      },
    });
    await ctx.prisma.product.create({
      data: {
        companyId: seller.id,
        categoryId: category.id,
        name: 'Cardamom',
        slug: 'cardamom',
        status: 'PENDING',
      },
    });
    const plan = await ctx.prisma.plan.create({
      data: { code: 'gold', name: 'Gold', pricePaise: 100000, productLimit: 50 },
    });
    const payment = await ctx.prisma.payment.create({
      data: {
        companyId: seller.id,
        userId: seller.ownerId,
        kind: 'PLAN',
        planId: plan.id,
        description: 'Gold plan',
        listPricePaise: 100000,
        taxablePaise: 100000,
        gstPaise: 18000,
        amountPaise: 118000,
        razorpayOrderId: 'order_360',
        razorpayPaymentId: 'pay_360',
        status: 'PAID',
        method: 'upi',
        paidAt: new Date(),
      },
    });
    await ctx.prisma.subscription.create({
      data: {
        companyId: seller.id,
        planId: plan.id,
        paymentId: payment.id,
        status: 'ACTIVE',
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 300 * 24 * hour),
      },
    });
    await ctx.prisma.payment.create({
      data: {
        companyId: seller.id,
        userId: seller.ownerId,
        kind: 'PLAN',
        planId: plan.id,
        description: 'Failed try',
        listPricePaise: 1,
        taxablePaise: 1,
        gstPaise: 0,
        amountPaise: 1,
        razorpayOrderId: 'order_failed',
        status: 'FAILED',
      },
    });
    const buyer = await ctx.prisma.user.findUniqueOrThrow({ where: { id: ids.buyerUser } });
    await ctx.prisma.enquiry.create({
      data: {
        companyId: seller.id,
        buyerId: buyer.id,
        name: 'P',
        email: buyer.email,
        message: 'SECRET PRIVATE MESSAGE',
      },
    });
    const sellerLead = await ctx.prisma.crmLead.create({
      data: {
        userId: seller.ownerId,
        companyId: seller.id,
        email: 'seller@wf.example',
        name: 'Ravi Seller',
        companyName: 'Kerala Spice Traders',
        customerType: 'SELLER',
        registeredAt: new Date(),
        score: 80,
        temperature: 'HOT',
        assignedToId: ids.caller,
        scoreEntries: {
          create: [
            {
              type: 'REGISTERED',
              points: 60,
              reason: 'New registration (+60)',
              occurredAt: new Date(),
            },
          ],
        },
        activities: {
          create: [
            {
              userId: seller.ownerId,
              type: 'REGISTERED',
              points: 60,
              occurredAt: new Date(),
              eventId: 'ev-360',
            },
          ],
        },
      },
    });

    const d = await row(tokens.caller, sellerLead.id);
    expect(d.customer).toEqual(
      expect.objectContaining({ email: 'seller@wf.example', emailVerified: true }),
    );
    expect(d.company).toEqual(
      expect.objectContaining({
        name: 'Kerala Spice Traders',
        products: { total: 2, active: 1, pending: 1, draft: 0 },
      }),
    );
    expect(d.membership.current?.plan).toBe('Gold');
    expect(d.membership.payments).toHaveLength(1);
    expect(d.membership.payments[0]).toEqual(
      expect.objectContaining({ amountPaise: 118000, method: 'upi' }),
    );
    expect(d.membership.failedOrAbandoned).toBe(1);
    expect(d.timeline[0]).toEqual(
      expect.objectContaining({ type: 'REGISTERED', label: 'New registration', points: 60 }),
    );
    expect(d.scoreEntries[0]?.reason).toBe('New registration (+60)');
    expect(d.permissions).toEqual({ canWrite: true, canAssign: false });
    expect(JSON.stringify(d)).not.toContain('SECRET PRIVATE MESSAGE');
    expect((await row(tokens.manager, sellerLead.id)).permissions).toEqual({
      canWrite: true,
      canAssign: true,
    });
    expect((await row(tokens.viewer, sellerLead.id)).permissions.canWrite).toBe(false);

    // The buyer's enquiry shows on the buyer's own profile.
    const buyerLead = await makeLead('Enquirer', { assignedToId: ids.caller });
    await ctx.prisma.enquiry.create({
      data: {
        companyId: seller.id,
        buyerId: buyerLead.userId,
        name: 'E',
        email: buyerLead.email,
        message: 'hello',
      },
    });
    const bd = await row(tokens.caller, buyerLead.id);
    expect(bd.buying.enquiries).toBe(1);
    expect(bd.buying.recent[0]?.title).toContain('Kerala Spice Traders');
  });

  it('keeps a telecaller to their own leads and a viewer read-only', async () => {
    const mine = await makeLead('Mine Lead', { assignedToId: ids.caller });
    const theirs = await makeLead('Their Lead', { assignedToId: ids.other });
    await get(`/leads/${theirs.id}`, tokens.caller, 404);
    await post(`/leads/${theirs.id}/calls`, tokens.caller, { outcome: 'NO_ANSWER' }).expect(404);
    await post(`/leads/${theirs.id}/notes`, tokens.caller, { body: 'peek' }).expect(404);
    await post(`/leads/${mine.id}/calls`, tokens.viewer, { outcome: 'NO_ANSWER' }).expect(403);
    await post(`/leads/${mine.id}/notes`, tokens.viewer, { body: 'x' }).expect(403);
    await post(`/leads/${mine.id}/calls`, tokens.buyer, { outcome: 'NO_ANSWER' }).expect(403);
  });

  it('records calls and applies each outcome to the lead', async () => {
    const lead = await makeLead('Call Target', { assignedToId: ids.caller, newReg: true });

    // Not reached: logged, but it is not first contact.
    const noAnswer = await post(`/leads/${lead.id}/calls`, tokens.caller, {
      outcome: 'NO_ANSWER',
      notes: 'Rang out',
    }).expect(201);
    expect((noAnswer.body.data as CrmCall).outcome).toBe('NO_ANSWER');
    let d = await row(tokens.caller, lead.id);
    expect(d.lead.status).toBe('NEW');
    expect(d.lead.lastCallAt).not.toBeNull();
    expect(d.tags.map((t) => t.tag)).toContain('NEW_REGISTRATION');
    expect(d.followUps.some((f) => f.kind === 'FIRST_CONTACT' && f.status === 'OPEN')).toBe(true);

    // A callback needs a time.
    await post(`/leads/${lead.id}/calls`, tokens.caller, { outcome: 'CALLBACK_REQUESTED' }).expect(
      400,
    );
    // No future calls, no past follow-ups.
    await post(`/leads/${lead.id}/calls`, tokens.caller, {
      outcome: 'CONNECTED',
      calledAt: inHours(5),
    }).expect(400);
    await post(`/leads/${lead.id}/calls`, tokens.caller, {
      outcome: 'FOLLOW_UP_REQUIRED',
      nextFollowUpAt: inHours(-48),
    }).expect(400);

    // Spoke to them: first contact done, and they want a call back tomorrow.
    const callbackAt = inHours(24);
    await post(`/leads/${lead.id}/calls`, tokens.caller, {
      outcome: 'CALLBACK_REQUESTED',
      durationSeconds: 95,
      interest: 'HIGH',
      customerResponse: 'Wants pricing for the Gold plan',
      requirements: 'Export packaging',
      nextFollowUpAt: callbackAt,
    }).expect(201);
    d = await row(tokens.caller, lead.id);
    expect(d.lead.status).toBe('FOLLOW_UP');
    expect(d.lead.firstContactAt).not.toBeNull();
    expect(d.lead.nextFollowUpAt).toBe(callbackAt);
    expect(d.tags.map((t) => t.tag)).not.toContain('NEW_REGISTRATION');
    expect(d.tags.map((t) => t.tag)).toContain('CALLBACK_REQUESTED');
    expect(d.followUps.find((f) => f.kind === 'FIRST_CONTACT')?.status).toBe('DONE');
    expect(d.followUps.find((f) => f.kind === 'CALLBACK')?.status).toBe('OPEN');
    expect(d.calls).toHaveLength(2);
    expect(d.calls[0]).toEqual(
      expect.objectContaining({
        outcome: 'CALLBACK_REQUESTED',
        durationSeconds: 95,
        interest: 'HIGH',
      }),
    );
    expect(d.statusHistory[0]).toEqual(expect.objectContaining({ from: 'NEW', to: 'FOLLOW_UP' }));
    // A call with no duration entered never invents one.
    expect(d.calls[1]?.durationSeconds).toBeNull();

    // Interested, then converted by the telecaller.
    await post(`/leads/${lead.id}/calls`, tokens.caller, { outcome: 'INTERESTED' }).expect(201);
    expect((await row(tokens.caller, lead.id)).lead.status).toBe('INTERESTED');
  });

  it('hides unassigned leads from telecallers, and stops all calls on do not contact', async () => {
    const lead = await makeLead('Free Lead', { newReg: true });
    await get(`/leads/${lead.id}`, tokens.other, 404);
    await post(`/leads/${lead.id}/assign`, tokens.manager, { assigneeId: ids.other }).expect(200);
    await post(`/leads/${lead.id}/calls`, tokens.other, { outcome: 'CONNECTED' }).expect(201);
    let d = await row(tokens.other, lead.id);
    expect(d.lead.assignedTo?.id).toBe(ids.other);
    expect(d.lead.status).toBe('CONTACTED');
    expect(d.assignments[0]).toEqual(expect.objectContaining({ to: 'Ravi Caller' }));

    await post(`/leads/${lead.id}/follow-ups`, tokens.other, { dueAt: inHours(48) }).expect(201);
    await post(`/leads/${lead.id}/calls`, tokens.other, {
      outcome: 'DO_NOT_CONTACT',
      notes: 'Asked to stop',
    }).expect(201);
    d = await row(tokens.other, lead.id);
    expect(d.lead.status).toBe('DO_NOT_CONTACT');
    expect(d.lead.doNotContact).toBe(true);
    expect(d.followUps.filter((f) => f.status === 'OPEN')).toHaveLength(0);
    expect(d.lead.nextFollowUpAt).toBeNull();
    // No more calls or follow-ups, and out of the Call First queue.
    await post(`/leads/${lead.id}/calls`, tokens.other, { outcome: 'CONNECTED' }).expect(409);
    await post(`/leads/${lead.id}/follow-ups`, tokens.other, { dueAt: inHours(48) }).expect(409);
    const queue = await get<CrmLeadRow[]>('/leads?view=call_first&limit=50', tokens.admin);
    expect(queue.data.map((r) => r.id)).not.toContain(lead.id);
    // Only a manager can allow contact again.
    await patch(`/leads/${lead.id}/status`, tokens.other, { status: 'NEW' }).expect(403);
    await patch(`/leads/${lead.id}/status`, tokens.manager, {
      status: 'NEW',
      reason: 'Customer called us',
    }).expect(200);
    expect((await row(tokens.manager, lead.id)).lead.doNotContact).toBe(false);
  });

  it('keeps notes and status history with who did it', async () => {
    const lead = await makeLead('Notes Lead', { assignedToId: ids.caller });
    await post(`/leads/${lead.id}/notes`, tokens.caller, {
      body: 'Prefers calls after 4pm',
    }).expect(201);
    await post(`/leads/${lead.id}/notes`, tokens.caller, { body: '' }).expect(400);
    await patch(`/leads/${lead.id}/status`, tokens.caller, {
      status: 'LOST',
      reason: 'Went with a rival',
    }).expect(200);
    const d = await row(tokens.caller, lead.id);
    expect(d.notes[0]).toEqual(expect.objectContaining({ body: 'Prefers calls after 4pm' }));
    expect(d.notes[0]?.author?.name).toBe('Asha Caller');
    expect(d.statusHistory[0]).toEqual(
      expect.objectContaining({
        from: 'NEW',
        to: 'LOST',
        by: 'Asha Caller',
        reason: 'Went with a rival',
      }),
    );
    const audit = await ctx.prisma.crmAuditLog.findFirst({
      where: { action: 'lead.status', entityId: lead.id },
    });
    expect(audit).not.toBeNull();
  });

  it('lets only managers and admins assign, and only to active telecallers', async () => {
    const lead = await makeLead('Assign Me');
    await post(`/leads/${lead.id}/assign`, tokens.caller, { assigneeId: ids.caller }).expect(403);
    await post(`/leads/${lead.id}/assign`, tokens.viewer, { assigneeId: ids.caller }).expect(403);
    await post(`/leads/${lead.id}/assign`, tokens.manager, { assigneeId: ids.buyerUser }).expect(
      400,
    );
    await post(`/leads/${lead.id}/assign`, tokens.manager, { assigneeId: ids.viewer }).expect(400);
    await post(`/leads/${lead.id}/assign`, tokens.manager, {
      assigneeId: ids.caller,
      reason: 'Her area',
    }).expect(200);
    let d = await row(tokens.caller, lead.id);
    expect(d.lead.assignedTo?.id).toBe(ids.caller);
    expect(d.assignments[0]).toEqual(
      expect.objectContaining({ to: 'Asha Caller', by: 'Meera Manager', reason: 'Her area' }),
    );
    const alert = await ctx.prisma.notification.findFirst({
      where: { userId: ids.caller, title: 'New lead assigned' },
    });
    expect(alert?.link).toBe(`/admin/telecrm/leads/${lead.id}`);

    // Reassigned: the first telecaller loses sight of it, the second gains it.
    await post(`/leads/${lead.id}/assign`, tokens.admin, { assigneeId: ids.other }).expect(200);
    await get(`/leads/${lead.id}`, tokens.caller, 404);
    d = await row(tokens.other, lead.id);
    expect(d.assignments.map((a) => a.to)).toEqual(['Ravi Caller', 'Asha Caller']);
    await post(`/leads/${lead.id}/assign`, tokens.admin, { assigneeId: null }).expect(200);
    expect((await row(tokens.admin, lead.id)).lead.assignedTo).toBeNull();
  });

  it('shares unassigned leads between available telecallers', async () => {
    await ctx.prisma.crmLead.updateMany({ data: { assignedToId: null, assignedAt: null } });
    await ctx.prisma.crmLead.updateMany({ data: { status: 'LOST' } });
    for (let i = 0; i < 6; i += 1) await makeLead(`Batch ${i}`);
    await post('/assignments/auto', tokens.caller, { mode: 'ROUND_ROBIN' }).expect(403);
    await ctx.prisma.crmStaff.update({
      where: { userId: ids.other },
      data: { isAvailable: false },
    });
    let res = await post('/assignments/auto', tokens.manager, { mode: 'WORKLOAD' }).expect(200);
    expect(res.body.data).toEqual({ assigned: 6, skipped: 0 });
    expect(
      await ctx.prisma.crmLead.count({
        where: { assignedToId: ids.caller, name: { startsWith: 'Batch' } },
      }),
    ).toBe(6);

    // Everyone available: a fresh batch is split evenly.
    await ctx.prisma.crmStaff.update({ where: { userId: ids.other }, data: { isAvailable: true } });
    await ctx.prisma.crmLead.updateMany({
      where: { name: { startsWith: 'Batch' } },
      data: { assignedToId: null },
    });
    await ctx.prisma.crmLead.updateMany({
      where: { name: { startsWith: 'Batch' } },
      data: { status: 'NEW' },
    });
    res = await post('/assignments/auto', tokens.admin, { mode: 'WORKLOAD' }).expect(200);
    expect(res.body.data.assigned).toBe(6);
    const a = await ctx.prisma.crmLead.count({
      where: { assignedToId: ids.caller, name: { startsWith: 'Batch' } },
    });
    const b = await ctx.prisma.crmLead.count({
      where: { assignedToId: ids.other, name: { startsWith: 'Batch' } },
    });
    expect(a + b).toBe(6);
    expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
  });

  it('lists today, upcoming, overdue and callback follow-ups and completes them', async () => {
    await ctx.prisma.crmFollowUp.deleteMany();
    const lead = await makeLead('Follow Me', { assignedToId: ids.caller });
    const other = await makeLead('Not Mine', { assignedToId: ids.other });
    // 12:00 on today's date in India (UTC+5:30), so it is inside today's window whenever this runs.
    const ist = 330 * 60 * 1000;
    const istDay = Math.floor((Date.now() + ist) / (24 * hour)) * 24 * hour - ist;
    const today = new Date(istDay + 12 * hour);
    const make = (leadId: string, dueAt: Date, kind: 'FOLLOW_UP' | 'CALLBACK' = 'FOLLOW_UP') =>
      ctx.prisma.crmFollowUp.create({ data: { leadId, kind, dueAt, assigneeId: ids.caller } });
    await make(lead.id, today);
    await make(lead.id, new Date(Date.now() + 3 * 24 * hour));
    await make(lead.id, new Date(Date.now() - 3 * 24 * hour), 'CALLBACK');
    await make(other.id, new Date(Date.now() - 24 * hour));

    const list = (when: string, token: string) =>
      get<CrmFollowUpRow[]>(`/follow-ups?when=${when}`, token).then((r) => r.data);
    expect((await list('today', tokens.caller)).map((f) => f.lead.name)).toEqual(['Follow Me']);
    expect((await list('upcoming', tokens.caller)).length).toBe(1);
    // Noon today counts as overdue once noon has passed.
    const noonPassed = today.getTime() < Date.now() ? 1 : 0;
    expect((await list('overdue', tokens.caller)).length).toBe(1 + noonPassed);
    expect((await list('callbacks', tokens.caller)).length).toBe(1);
    // A manager sees the whole team's overdue work; the telecaller only their own.
    expect((await list('overdue', tokens.manager)).length).toBe(2 + noonPassed);

    for (const due of await list('overdue', tokens.caller)) {
      await patch(`/follow-ups/${due.id}`, tokens.caller, { action: 'done', note: 'Spoke' }).expect(
        200,
      );
    }
    expect(await list('overdue', tokens.caller)).toHaveLength(0);
    const theirs = (await list('overdue', tokens.manager))[0];
    expect(theirs?.lead.name).toBe('Not Mine');
    await patch(`/follow-ups/${theirs?.id}`, tokens.caller, { action: 'done' }).expect(404);
    await patch(`/follow-ups/${theirs?.id}`, tokens.viewer, { action: 'done' }).expect(403);
  });

  it('keeps a calling history that telecallers see only for their own calls', async () => {
    const mine = await get<CrmCallRow[]>('/calls?limit=50', tokens.caller);
    expect(mine.meta.total).toBeGreaterThan(0);
    expect(mine.data.every((c) => c.caller?.id === ids.caller)).toBe(true);
    const all = await get<CrmCallRow[]>('/calls?limit=50', tokens.manager);
    expect(all.meta.total).toBeGreaterThan(mine.meta.total);
    const dnc = await get<CrmCallRow[]>('/calls?outcome=DO_NOT_CONTACT', tokens.manager);
    expect(dnc.data.map((c) => c.outcome)).toEqual(['DO_NOT_CONTACT']);
    expect(dnc.data[0]?.lead.name).toBe('Free Lead');
    const todayIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      new Date(),
    );
    const today = await get<CrmCallRow[]>(`/calls?from=${todayIst}&to=${todayIst}`, tokens.manager);
    expect(today.meta.total).toBe(all.meta.total);
    expect(
      (await get<CrmCallRow[]>('/calls?from=2020-01-01&to=2020-01-02', tokens.manager)).meta.total,
    ).toBe(0);
  });

  it('manages the team: admins only, with a record of every change', async () => {
    await ctx.prisma.user.create({ data: { email: 'newhire@wf.example', name: 'New Hire' } });
    await post('/team', tokens.manager, { email: 'newhire@wf.example', role: 'TELECALLER' }).expect(
      403,
    );
    await post('/team', tokens.admin, { email: 'nobody@wf.example', role: 'TELECALLER' }).expect(
      400,
    );
    await post('/team', tokens.admin, { email: 'admin@wf.example', role: 'TELECALLER' }).expect(
      409,
    );
    await post('/team', tokens.admin, { email: 'caller@wf.example', role: 'TELECALLER' }).expect(
      409,
    );
    await post('/team', tokens.admin, {
      email: 'newhire@wf.example',
      role: 'TELECALLER',
      dailyCallTarget: 30,
    }).expect(201);

    const team = (await get<CrmTeamMember[]>('/team', tokens.manager)).data;
    const hire = team.find((m) => m.email === 'newhire@wf.example');
    expect(hire).toEqual(
      expect.objectContaining({ role: 'TELECALLER', dailyCallTarget: 30, isActive: true }),
    );
    expect(team.find((m) => m.userId === ids.caller)?.callsToday).toBeGreaterThan(0);
    await get('/team', tokens.caller, 403);
    await get('/team', tokens.buyer, 403);

    await patch(`/team/${hire?.userId}`, tokens.manager, { isAvailable: false }).expect(403);
    await patch(`/team/${hire?.userId}`, tokens.admin, {
      isAvailable: false,
      role: 'VIEWER',
    }).expect(200);
    const after = (await get<CrmTeamMember[]>('/team', tokens.admin)).data.find(
      (m) => m.userId === hire?.userId,
    );
    expect(after).toEqual(expect.objectContaining({ isAvailable: false, role: 'VIEWER' }));
    await patch('/team/nope', tokens.admin, { isActive: false }).expect(404);

    const log = await ctx.prisma.crmAuditLog.findMany({
      where: { action: { startsWith: 'team.' } },
    });
    expect(log.map((l) => l.action).sort()).toEqual(['team.add', 'team.update']);
    // The account menu shows the CRM link to active team members only.
    const meRole = async (token: string) =>
      (await http().get('/api/v1/auth/me').set(bearer(token)).expect(200)).body.data.crmRole as
        string | null;
    expect(await meRole(tokens.viewer)).toBe('VIEWER');
    expect(await meRole(tokens.caller)).toBe('TELECALLER');
    expect(await meRole(tokens.manager)).toBe('SALES_MANAGER');
    expect(await meRole(tokens.buyer)).toBeNull();
    expect(await meRole(tokens.admin)).toBeNull();

    // A deactivated member loses access at once.
    await patch(`/team/${ids.viewer}`, tokens.admin, { isActive: false }).expect(200);
    await get('/me', tokens.viewer, 403);
    expect(await meRole(tokens.viewer)).toBeNull();
  });

  it('adds an employee who has no account yet and tells them how to sign in', async () => {
    ctx.jobs.clear();
    // A new person needs a name so their account can be created.
    await post('/team', tokens.admin, { email: 'nobody@wf.example', role: 'TELECALLER' }).expect(
      400,
    );
    const res = await post('/team', tokens.admin, {
      email: 'Fresh.Hire@wf.example',
      name: 'Fresh Hire',
      phone: '+919876543210',
      role: 'TELECALLER',
      dailyCallTarget: 25,
    }).expect(201);
    expect(res.body.data).toEqual({ ok: true, accountCreated: true });

    const user = await ctx.prisma.user.findUniqueOrThrow({
      where: { email: 'fresh.hire@wf.example' },
      include: { crmStaff: true },
    });
    expect(user).toEqual(expect.objectContaining({ name: 'Fresh Hire', phone: '+919876543210' }));
    expect(user.crmStaff).toEqual(
      expect.objectContaining({ role: 'TELECALLER', dailyCallTarget: 25, isActive: true }),
    );
    // A colleague, never a customer lead.
    expect(await ctx.prisma.crmLead.count({ where: { userId: user.id } })).toBe(0);
    const invite = ctx.jobs
      .notifications('ACCOUNT')
      .find((n) => n.email === 'fresh.hire@wf.example');
    expect(invite?.userId ?? null).toBeNull();
    expect(invite?.body).toContain('telecalling executive');

    // They sign in with an email code and land in the CRM with their own scope.
    const token = await signIn('fresh.hire@wf.example');
    const me = await get<{ role: string; scope: string }>('/me', token);
    expect(me.data).toEqual({ role: 'TELECALLER', scope: 'OWN' });
    // Adding the same person again is refused.
    await post('/team', tokens.admin, {
      email: 'fresh.hire@wf.example',
      name: 'x y',
      role: 'VIEWER',
    }).expect(409);
  });

  it('hands a batch of leads, with their calling history, to one employee', async () => {
    const [a, b, c] = [
      await makeLead('Bulk A'),
      await makeLead('Bulk B'),
      await makeLead('Bulk C'),
    ];
    const closed = await makeLead('Bulk Closed');
    await ctx.prisma.crmLead.update({ where: { id: closed.id }, data: { status: 'LOST' } });
    const dnc = await makeLead('Bulk DNC');
    await ctx.prisma.crmLead.update({ where: { id: dnc.id }, data: { doNotContact: true } });

    // Lead A was worked by someone else: its calls and open follow-up must move with it.
    await ctx.prisma.crmLead.update({ where: { id: a.id }, data: { assignedToId: ids.other } });
    await ctx.prisma.crmCallLog.create({
      data: {
        leadId: a.id,
        callerId: ids.other,
        outcome: 'INTERESTED',
        calledAt: new Date(),
        notes: 'Wants a quote',
      },
    });
    await ctx.prisma.crmFollowUp.create({
      data: {
        leadId: a.id,
        kind: 'FOLLOW_UP',
        dueAt: new Date(Date.now() + 24 * hour),
        assigneeId: ids.other,
      },
    });
    ctx.jobs.clear();
    await ctx.prisma.notification.deleteMany({ where: { userId: ids.caller } });

    const pick = [a.id, b.id, closed.id, dnc.id];
    await post('/assignments/bulk', tokens.caller, {
      assigneeId: ids.caller,
      leadIds: pick,
    }).expect(403);
    await post('/assignments/bulk', tokens.manager, {
      assigneeId: ids.buyerUser,
      leadIds: pick,
    }).expect(400);
    // Exactly one of leadIds or filter.
    await post('/assignments/bulk', tokens.manager, { assigneeId: ids.caller }).expect(400);
    await post('/assignments/bulk', tokens.manager, {
      assigneeId: ids.caller,
      leadIds: pick,
      filter: { view: 'all' },
    }).expect(400);

    const res = await post('/assignments/bulk', tokens.manager, {
      assigneeId: ids.caller,
      leadIds: pick,
      reason: 'Her territory',
    }).expect(200);
    expect(res.body.data).toEqual({ matched: 4, assigned: 2, skipped: 2, remaining: 0 });

    const moved = await row(tokens.caller, a.id);
    expect(moved.lead.assignedTo?.id).toBe(ids.caller);
    expect(moved.calls[0]).toEqual(
      expect.objectContaining({ outcome: 'INTERESTED', notes: 'Wants a quote' }),
    );
    expect(moved.followUps.find((f) => f.status === 'OPEN')?.assignee?.id).toBe(ids.caller);
    expect(moved.assignments[0]).toEqual(
      expect.objectContaining({
        to: 'Asha Caller',
        from: 'Ravi Caller',
        by: 'Meera Manager',
        reason: 'Her territory',
      }),
    );
    await get(`/leads/${a.id}`, tokens.other, 404); // the previous owner no longer sees it
    // Closed and do-not-contact leads stay where they were.
    expect((await row(tokens.admin, closed.id)).lead.assignedTo).toBeNull();
    expect((await row(tokens.admin, dnc.id)).lead.assignedTo).toBeNull();

    const alert = await ctx.prisma.notification.findFirst({
      where: { userId: ids.caller, title: 'New leads assigned' },
    });
    expect(alert?.body).toContain('2 leads');
    expect(await ctx.prisma.crmAuditLog.count({ where: { action: 'lead.bulk-assign' } })).toBe(1);

    // Everything still unassigned in a view can go to one employee in one step.
    const again = await post('/assignments/bulk', tokens.admin, {
      assigneeId: ids.caller,
      leadIds: [a.id, b.id],
    }).expect(200);
    expect(again.body.data).toEqual({ matched: 2, assigned: 0, skipped: 2, remaining: 0 });
    const byFilter = await post('/assignments/bulk', tokens.admin, {
      assigneeId: ids.other,
      filter: { view: 'unassigned' },
    }).expect(200);
    expect(byFilter.body.data.assigned).toBeGreaterThanOrEqual(1);
    const stillOpen = await ctx.prisma.crmLead.count({
      where: {
        assignedToId: null,
        doNotContact: false,
        status: { notIn: ['CONVERTED', 'LOST', 'DO_NOT_CONTACT'] },
      },
    });
    expect(stillOpen).toBe(0);
    expect((await row(tokens.other, c.id)).lead.assignedTo?.id).toBe(ids.other);
    // Taking leads back.
    await post('/assignments/bulk', tokens.admin, { assigneeId: null, leadIds: [c.id] }).expect(
      200,
    );
    expect((await row(tokens.admin, c.id)).lead.assignedTo).toBeNull();
  });
});
