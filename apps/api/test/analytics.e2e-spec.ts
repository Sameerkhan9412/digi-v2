import { istDay, JOB_NAMES, type SellerAnalytics } from '@digimart/shared';
import request from 'supertest';
import { AnalyticsService } from '../src/analytics/analytics.service';
import { createTestApp, resetDatabase, type TestContext } from './utils';

/**
 * Phase 3 seller analytics and lead matching (ADR-0016), against real PostgreSQL + Redis:
 * events become per-day counters, the seller's own views are ignored, the report is
 * zero-filled with top products, and a live buy lead queues a matching job.
 */
describe('Analytics and lead matching (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const tokens = { seller: '', buyer: '' };
  const ids = { company: '', product: '', other: '' };

  async function signIn(email: string): Promise<string> {
    await http().post('/api/v1/auth/otp/request').send({ email }).expect(202);
    const res = await http()
      .post('/api/v1/auth/otp/verify')
      .send({ email, code: ctx.mail.lastCodeFor(email) })
      .expect(200);
    return (res.body as { data: { accessToken: string } }).data.accessToken;
  }

  const report = async (days = 30): Promise<SellerAnalytics> =>
    (
      await http()
        .get(`/api/v1/seller/analytics?days=${days}`)
        .set(bearer(tokens.seller))
        .expect(200)
    ).body.data as SellerAnalytics;

  beforeAll(async () => {
    ctx = await createTestApp();
    await resetDatabase(ctx.prisma);
    const p = ctx.prisma;
    const category = await p.category.create({ data: { name: 'Spices', slug: 'spices' } });
    const company = await p.company.create({
      data: {
        owner: { create: { email: 'owner@kerala.example', name: 'Ravi Menon', role: 'SELLER' } },
        name: 'Kerala Spice Traders',
        slug: 'kerala-spice-traders',
        businessType: 'EXPORTER',
        city: 'Kochi',
        state: 'Kerala',
        status: 'APPROVED',
      },
    });
    ids.company = company.id;
    const product = (name: string, slug: string) =>
      p.product.create({
        data: { companyId: company.id, categoryId: category.id, name, slug, status: 'ACTIVE' },
      });
    ids.product = (await product('Black Pepper 550 GL', 'black-pepper-550')).id;
    ids.other = (await product('Green Cardamom 8 mm', 'green-cardamom-8mm')).id;
    await p.user.create({
      data: { email: 'buyer@e2e.example', name: 'Priya', phone: '+919000010100' },
    });
    tokens.seller = await signIn('owner@kerala.example');
    tokens.buyer = await signIn('buyer@e2e.example');
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('starts empty and zero-filled', async () => {
    const data = await report();
    expect(data.series).toHaveLength(30);
    expect(data.to).toBe(istDay(new Date()));
    expect(data.totals).toEqual({
      productViews: 0,
      profileViews: 0,
      contactReveals: 0,
      enquiries: 0,
    });
    expect(data.topProducts).toEqual([]);
    expect((await report(90)).series).toHaveLength(90);
    await http().get('/api/v1/seller/analytics?days=7').set(bearer(tokens.seller)).expect(400);
    await http().get('/api/v1/seller/analytics').set(bearer(tokens.buyer)).expect(403);
  });

  it('counts views, profile views, contact reveals and enquiries per day', async () => {
    // Product views: a buyer twice (deduplicated) and the owner (ignored).
    for (const token of [tokens.buyer, tokens.buyer, tokens.seller]) {
      await http().post(`/api/v1/products/${ids.product}/views`).set(bearer(token)).expect(204);
    }
    await http()
      .post(`/api/v1/products/${ids.other}/views`)
      .set('user-agent', 'guest-a')
      .expect(204);
    await http()
      .post(`/api/v1/products/${ids.other}/views`)
      .set('user-agent', 'guest-b')
      .expect(204);
    await http()
      .post(`/api/v1/products/${ids.other}/views`)
      .set('user-agent', 'guest-c')
      .expect(204);
    // Profile views.
    await http()
      .post('/api/v1/companies/kerala-spice-traders/views')
      .set(bearer(tokens.buyer))
      .expect(204);
    await http()
      .post('/api/v1/companies/kerala-spice-traders/views')
      .set(bearer(tokens.seller))
      .expect(204);
    await http().post('/api/v1/companies/no-such-company/views').expect(204);
    // A contact reveal and an enquiry on the pepper.
    await http()
      .post('/api/v1/companies/kerala-spice-traders/contact')
      .set(bearer(tokens.buyer))
      .send({ productId: ids.product })
      .expect(200);
    await http()
      .post('/api/v1/enquiries')
      .set(bearer(tokens.buyer))
      .send({
        companySlug: 'kerala-spice-traders',
        productId: ids.product,
        message: 'Please quote for 500 kg of 550 GL pepper delivered to Mumbai.',
        name: 'Priya',
        email: 'buyer@e2e.example',
      })
      .expect(201);

    const data = await report();
    expect(data.totals).toEqual({
      productViews: 4,
      profileViews: 1,
      contactReveals: 1,
      enquiries: 1,
    });
    expect(data.series.at(-1)).toMatchObject({ date: istDay(new Date()), productViews: 4 });
    expect(data.topProducts.map((p) => [p.slug, p.views, p.enquiries])).toEqual([
      ['green-cardamom-8mm', 3, 0],
      ['black-pepper-550', 1, 1],
    ]);
  });

  it('compares with the previous period', async () => {
    const lastMonth = new Date(Date.now() - 40 * 24 * 3600 * 1000);
    await ctx.app.get(AnalyticsService).track('enquiry', { companyId: ids.company }, lastMonth);
    const data = await report();
    expect(data.previous.enquiries).toBe(1);
    expect(data.totals.enquiries).toBe(1);
    expect((await report(90)).totals.enquiries).toBe(2);
  });

  it('queues lead matching once when a buy lead goes live', async () => {
    ctx.jobs.clear();
    const res = await http()
      .post('/api/v1/requirements')
      .set(bearer(tokens.buyer))
      .send({
        title: 'Need 200 kg black pepper 550 GL',
        category: 'spices',
        quantity: '200',
        unit: 'Kg',
        city: 'Mumbai',
        contactName: 'Priya',
        contactEmail: 'buyer@e2e.example',
      })
      .expect(201);
    expect(ctx.jobs.jobs.filter((j) => j.name === JOB_NAMES.LEADS_MATCH)).toEqual([
      { queue: 'leads', name: JOB_NAMES.LEADS_MATCH, data: { requirementId: res.body.data.id } },
    ]);
  });
});
