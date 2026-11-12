import request from 'supertest';
import { RedisService } from '../src/redis/redis.service';
import { createTestApp, resetDatabase, type TestContext } from './utils';

/**
 * Phase 4 seller sites (ADR-0017) against real PostgreSQL + Redis: host resolution (subdomain,
 * verified custom domain and its twin, states), site content from marketplace data with the
 * theme's contact switches, and website enquiries landing as source=WEBSITE.
 */
describe('Seller sites (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());
  const ids = { company: '', product: '', otherProduct: '' };

  const resolve = (host: string) => http().get('/api/v1/sites/resolve').query({ host });
  const clearCache = () =>
    ctx.app
      .get(RedisService)
      .client.keys('site:host:*')
      .then((keys) => (keys.length ? ctx.app.get(RedisService).client.del(...keys) : 0));

  beforeAll(async () => {
    ctx = await createTestApp();
    await resetDatabase(ctx.prisma);
    await clearCache();
    const p = ctx.prisma;
    const category = await p.category.create({
      data: { name: 'Brass Handicrafts', slug: 'brass' },
    });
    const company = await p.company.create({
      data: {
        owner: { create: { email: 'owner@brass.example', name: 'Imran Ali', role: 'SELLER' } },
        name: 'Moradabad Brass Crafts',
        slug: 'moradabad-brass-crafts',
        businessType: 'MANUFACTURER',
        city: 'Moradabad',
        state: 'Uttar Pradesh',
        phone: '+919000020200',
        email: 'sales@brass.example',
        address: 'Civil Lines',
        about: 'Hand-crafted brass since 1987.',
        status: 'APPROVED',
        planTier: 2,
        planName: 'Gold',
        subdomain: 'moradabadbrass',
        siteStatus: 'PUBLISHED',
        themeId: 'classic-industrial',
        themeVersion: 'v1',
        themeConfig: { contact: { showPhone: false }, tagline: 'Brass City of India' },
      },
    });
    ids.company = company.id;
    ids.product = (
      await p.product.create({
        data: {
          companyId: company.id,
          categoryId: category.id,
          name: 'Brass Diya Set',
          slug: 'brass-diya-set',
          status: 'ACTIVE',
        },
      })
    ).id;
    const other = await p.company.create({
      data: {
        owner: { create: { email: 'owner@other.example', name: 'Other', role: 'SELLER' } },
        name: 'Other Co',
        slug: 'other-co',
        businessType: 'TRADER',
        city: 'Delhi',
        state: 'Delhi',
        status: 'APPROVED',
      },
    });
    ids.otherProduct = (
      await p.product.create({
        data: {
          companyId: other.id,
          categoryId: category.id,
          name: 'Other Lamp',
          slug: 'other-lamp',
          status: 'ACTIVE',
        },
      })
    ).id;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  beforeEach(async () => {
    await clearCache();
    ctx.jobs.clear();
  });

  it('resolves a subdomain to a live site and shows the Powered-by footer below Platinum', async () => {
    const res = await resolve('MoradabadBrass.localhost:3000').expect(200);
    expect(res.body.data).toEqual({
      canonicalHost: 'moradabadbrass.localhost',
      state: 'LIVE',
      company: { id: ids.company, slug: 'moradabad-brass-crafts', name: 'Moradabad Brass Crafts' },
      template: 'classic-industrial',
      version: 'v1',
      poweredBy: true,
    });
    await resolve('nobody.localhost').expect(404);
    expect((await resolve('nobody.localhost').expect(404)).body.error.code).toBe('SITE_NOT_FOUND');
  });

  it('answers a verified custom domain and its twin, with the custom domain canonical', async () => {
    await ctx.prisma.company.update({
      where: { id: ids.company },
      data: { customDomain: 'www.brass.example', domainVerifiedAt: null, planTier: 3 },
    });
    await resolve('www.brass.example').expect(404); // not verified yet
    await ctx.prisma.company.update({
      where: { id: ids.company },
      data: { domainVerifiedAt: new Date() },
    });
    await clearCache();
    for (const host of ['www.brass.example', 'brass.example', 'moradabadbrass.localhost']) {
      const res = await resolve(host).expect(200);
      expect(res.body.data).toMatchObject({ canonicalHost: 'www.brass.example', poweredBy: false });
    }
    await ctx.prisma.company.update({
      where: { id: ids.company },
      data: { customDomain: null, domainVerifiedAt: null, planTier: 2 },
    });
  });

  it.each([
    [{ siteStatus: 'UNPUBLISHED' as const }, 'UNPUBLISHED'],
    [{ planTier: 0 }, 'PLAN_EXPIRED'],
    [{ status: 'SUSPENDED' as const }, 'SUSPENDED'],
  ])('reports %o as %s and serves no content', async (change, state) => {
    await ctx.prisma.company.update({ where: { id: ids.company }, data: change });
    expect((await resolve('moradabadbrass.localhost').expect(200)).body.data.state).toBe(state);
    const content = await http()
      .get('/api/v1/sites/content')
      .query({ host: 'moradabadbrass.localhost' })
      .expect(404);
    expect(content.body.error.code).toBe('SITE_NOT_LIVE');
    await ctx.prisma.company.update({
      where: { id: ids.company },
      data: { siteStatus: 'PUBLISHED', planTier: 2, status: 'APPROVED' },
    });
  });

  it('serves content from the marketplace data, honouring the contact switches', async () => {
    const res = await http()
      .get('/api/v1/sites/content')
      .query({ host: 'moradabadbrass.localhost' })
      .expect(200);
    const data = res.body.data;
    expect(data.profile).toMatchObject({
      name: 'Moradabad Brass Crafts',
      about: 'Hand-crafted brass since 1987.',
    });
    expect(data.contact).toMatchObject({ phone: null, email: 'sales@brass.example' });
    expect(data.contact.address).toContain('Civil Lines');
    expect(data.theme).toMatchObject({
      template: 'classic-industrial',
      tagline: 'Brass City of India',
    });
    expect(data.featured.map((p: { slug: string }) => p.slug)).toEqual(['brass-diya-set']);
    expect(data.categories).toEqual([{ name: 'Brass Handicrafts', slug: 'brass', count: 1 }]);
    expect(data.productSlugs.map((p: { slug: string }) => p.slug)).toEqual(['brass-diya-set']);
    expect(data.hero).toEqual([]); // no theme banners and no company banner
  });

  it('turns a website enquiry into a normal enquiry with source=WEBSITE', async () => {
    const body = {
      host: 'moradabadbrass.localhost',
      productId: ids.product,
      name: 'Anita Desai',
      email: 'anita@buyer.example',
      message: 'Please quote for 200 diya sets with gift boxes.',
      quantity: '200',
      unit: 'Set',
    };
    const res = await http().post('/api/v1/sites/enquiries').send(body).expect(201);
    expect(res.body.data.product).toMatchObject({ slug: 'brass-diya-set' });
    const enquiry = await ctx.prisma.enquiry.findUniqueOrThrow({
      where: { id: res.body.data.id as string },
      select: { source: true, companyId: true, buyerId: true },
    });
    expect(enquiry).toEqual({ source: 'WEBSITE', companyId: ids.company, buyerId: null });
    expect(ctx.jobs.notifications('ENQUIRY_NEW')[0]).toMatchObject({
      title: 'New enquiry from your website (moradabadbrass.localhost)',
    });

    // Another seller's product cannot be enquired about through this site.
    await http()
      .post('/api/v1/sites/enquiries')
      .send({ ...body, productId: ids.otherProduct })
      .expect(404);
    // A general enquiry without a product goes to the site's company.
    const { productId: _omit, ...general } = body;
    await http().post('/api/v1/sites/enquiries').send(general).expect(201);
    // The spam trap and non-live sites are refused.
    await http()
      .post('/api/v1/sites/enquiries')
      .send({ ...general, website: 'http://spam.example' })
      .expect(400);
    await http()
      .post('/api/v1/sites/enquiries')
      .send({ ...general, host: 'nobody.localhost' })
      .expect(404);
  });

  describe('My Website editor', () => {
    let token = '';
    const bearer = () => ({ authorization: `Bearer ${token}` });
    const site = () => http().get('/api/v1/seller/site').set(bearer());

    beforeAll(async () => {
      const email = 'owner@brass.example';
      await http().post('/api/v1/auth/otp/request').send({ email }).expect(202);
      const res = await http()
        .post('/api/v1/auth/otp/verify')
        .send({ email, code: ctx.mail.lastCodeFor(email) })
        .expect(200);
      token = (res.body as { data: { accessToken: string } }).data.accessToken;
    });

    it('needs a signed-in seller', async () => {
      await http().get('/api/v1/seller/site').expect(401);
    });

    it('reads the saved site and its publish state', async () => {
      const res = await site().expect(200);
      expect(res.body.data).toMatchObject({
        status: 'PUBLISHED',
        state: 'LIVE',
        subdomain: 'moradabadbrass',
        canPublish: true,
        blockers: [],
        theme: { template: 'classic-industrial', tagline: 'Brass City of India' },
      });
    });

    it('saves part of the theme without resetting the rest, and refreshes the live site', async () => {
      await resolve('moradabadbrass.localhost').expect(200); // warm the cache
      const res = await http()
        .patch('/api/v1/seller/site')
        .set(bearer())
        .send({ template: 'export-pro', colors: { primary: '#123456', accent: '#eb6a0a' } })
        .expect(200);
      expect(res.body.data.theme).toMatchObject({
        template: 'export-pro',
        version: 'v1',
        tagline: 'Brass City of India',
        contact: { showPhone: false },
      });
      const live = await resolve('moradabadbrass.localhost').expect(200);
      expect(live.body.data.template).toBe('export-pro');

      await http()
        .patch('/api/v1/seller/site')
        .set(bearer())
        .send({ tagline: null })
        .expect(200)
        .expect((r) => expect(r.body.data.theme.tagline).toBeUndefined());
    });

    it('rejects invalid themes', async () => {
      await http()
        .patch('/api/v1/seller/site')
        .set(bearer())
        .send({ colors: { primary: 'red', accent: '#eb6a0a' } })
        .expect(400);
      await http()
        .patch('/api/v1/seller/site')
        .set(bearer())
        .send({ heroBanners: [{ image: 'https://evil.example/a.jpg', headline: 'Hi' }] })
        .expect(400);
    });

    it('locks the subdomain while published, then lets it change and rejects taken names', async () => {
      const locked = await http()
        .patch('/api/v1/seller/site')
        .set(bearer())
        .send({ subdomain: 'brasscrafts' })
        .expect(409);
      expect(locked.body.error.code).toBe('SUBDOMAIN_LOCKED');

      await http().post('/api/v1/seller/site/unpublish').set(bearer()).expect(200);
      expect((await resolve('moradabadbrass.localhost').expect(200)).body.data.state).toBe(
        'UNPUBLISHED',
      );

      await ctx.prisma.company.update({
        where: { id: ids.company },
        data: { subdomain: 'moradabadbrass' },
      });
      const other = await ctx.prisma.company.findUniqueOrThrow({ where: { slug: 'other-co' } });
      await ctx.prisma.company.update({ where: { id: other.id }, data: { subdomain: 'taken' } });
      const taken = await http()
        .patch('/api/v1/seller/site')
        .set(bearer())
        .send({ subdomain: 'taken' })
        .expect(409);
      expect(taken.body.error.code).toBe('SUBDOMAIN_TAKEN');
      await http()
        .patch('/api/v1/seller/site')
        .set(bearer())
        .send({ subdomain: 'www' })
        .expect(400);

      const moved = await http()
        .patch('/api/v1/seller/site')
        .set(bearer())
        .send({ subdomain: 'brasscrafts' })
        .expect(200);
      expect(moved.body.data.host).toBe('brasscrafts.localhost');
      await resolve('moradabadbrass.localhost').expect(404);
      await resolve('brasscrafts.localhost').expect(200);
    });

    it('previews an unpublished site and publishes only when allowed', async () => {
      const preview = await http().get('/api/v1/seller/site/preview').set(bearer()).expect(200);
      expect(preview.body.data.profile.name).toBe('Moradabad Brass Crafts');

      await ctx.prisma.company.update({ where: { id: ids.company }, data: { planTier: 0 } });
      const refused = await http().post('/api/v1/seller/site/publish').set(bearer()).expect(409);
      expect(refused.body.error.code).toBe('SITE_CANNOT_PUBLISH');
      expect((await site().expect(200)).body.data.blockers).toEqual([
        expect.objectContaining({ code: 'PLAN_REQUIRED' }),
      ]);

      await ctx.prisma.company.update({ where: { id: ids.company }, data: { planTier: 2 } });
      const live = await http().post('/api/v1/seller/site/publish').set(bearer()).expect(200);
      expect(live.body.data).toMatchObject({ status: 'PUBLISHED', state: 'LIVE' });
      expect((await resolve('brasscrafts.localhost').expect(200)).body.data.state).toBe('LIVE');
    });
  });

  describe('Custom domains', () => {
    let token = '';
    const bearer = () => ({ authorization: `Bearer ${token}` });
    const tls = (domain: string) => http().get('/api/v1/sites/tls-allowed').query({ domain });

    beforeAll(async () => {
      const email = 'owner@brass.example';
      await http().post('/api/v1/auth/otp/request').send({ email }).expect(202);
      const res = await http()
        .post('/api/v1/auth/otp/verify')
        .send({ email, code: ctx.mail.lastCodeFor(email) })
        .expect(200);
      token = (res.body as { data: { accessToken: string } }).data.accessToken;
      await ctx.prisma.company.update({
        where: { id: ids.company },
        data: { planTier: 2, customDomain: null, domainVerifiedAt: null, domainToken: null },
      });
    });

    it('connects a domain and returns the DNS records to add', async () => {
      const res = await http()
        .post('/api/v1/seller/site/domain')
        .set(bearer())
        .send({ domain: 'https://WWW.Brass.Example/products' })
        .expect(200);
      const domain = res.body.data.domain;
      expect(domain).toMatchObject({
        domain: 'www.brass.example',
        status: 'PENDING',
        cnameTarget: 'sites.localhost',
        isApex: false,
        txt: { name: '_digimart-verify.www.brass.example' },
      });
      expect(domain.txt.value).toMatch(/^digimart-verify=[0-9a-f]{32}$/);
      // Not verified yet: the domain serves nothing and gets no certificate.
      await resolve('www.brass.example').expect(404);
      await tls('www.brass.example').expect(404);
    });

    it('refuses platform domains, bad input and domains on a lower plan', async () => {
      const connect = (domain: string) =>
        http().post('/api/v1/seller/site/domain').set(bearer()).send({ domain });
      expect((await connect('sites.localhost').expect(400)).body.error.code).toBe(
        'DOMAIN_RESERVED',
      );
      await connect('not a domain').expect(400);

      await ctx.prisma.company.update({ where: { id: ids.company }, data: { planTier: 1 } });
      expect((await connect('www.other.example').expect(403)).body.error.code).toBe(
        'DOMAIN_PLAN_REQUIRED',
      );
      await ctx.prisma.company.update({ where: { id: ids.company }, data: { planTier: 2 } });
    });

    it('does not let two companies claim the same domain', async () => {
      const other = await ctx.prisma.company.findUniqueOrThrow({ where: { slug: 'other-co' } });
      await ctx.prisma.company.update({
        where: { id: other.id },
        data: { customDomain: 'shop.taken.example' },
      });
      const res = await http()
        .post('/api/v1/seller/site/domain')
        .set(bearer())
        .send({ domain: 'shop.taken.example' })
        .expect(409);
      expect(res.body.error.code).toBe('DOMAIN_TAKEN');
      await ctx.prisma.company.update({ where: { id: other.id }, data: { customDomain: null } });
    });

    it('allows certificates only for verified domains and existing subdomains', async () => {
      await ctx.prisma.company.update({
        where: { id: ids.company },
        data: { domainVerifiedAt: new Date() },
      });
      await tls('www.brass.example').expect(200);
      await tls('brass.example').expect(200); // bare twin
      await tls('brasscrafts.localhost').expect(200); // existing seller subdomain
      await tls('nobody.localhost').expect(404);
      await tls('evil.example').expect(404);
      await tls('www.localhost').expect(404); // reserved label
    });

    it('serves the site on the verified domain and disconnects cleanly', async () => {
      await clearCache();
      expect((await resolve('www.brass.example').expect(200)).body.data.canonicalHost).toBe(
        'www.brass.example',
      );
      const res = await http().delete('/api/v1/seller/site/domain').set(bearer()).expect(200);
      expect(res.body.data).toMatchObject({
        domain: null,
        customDomain: null,
        domainVerified: false,
      });
      await resolve('www.brass.example').expect(404);
      await http().post('/api/v1/seller/site/domain/verify').set(bearer()).expect(409);
    });
  });
});
