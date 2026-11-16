import request from 'supertest';
import { createTestApp, resetDatabase, type TestContext } from './utils';

/**
 * Seller workspace against real PostgreSQL + Redis: onboarding (role + token switch), company
 * profile with uploads, product CRUD with images/specs and moderation rules, the dashboard
 * overview, and buyer saved items. Cloudinary deletions are captured as worker jobs.
 */
describe('Seller workspace and saved items (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const root = 'digimart360/development';
  const upload = (publicId: string) => ({
    url: `https://res.cloudinary.com/e2e-cloud/image/upload/v1712345678/${publicId}.jpg`,
    publicId,
  });

  const ids = {
    industrial: '',
    plastics: '',
    rivalProduct: '',
    rivalCompany: '',
    company: '',
    product: '',
    copy: '',
  };
  const tokens = { seller: '', buyer: '', rival: '' };

  async function signIn(email: string): Promise<string> {
    await http().post('/api/v1/auth/otp/request').send({ email }).expect(202);
    const res = await http()
      .post('/api/v1/auth/otp/verify')
      .send({ email, code: ctx.mail.lastCodeFor(email) })
      .expect(200);
    return (res.body as { data: { accessToken: string } }).data.accessToken;
  }

  const onboarding = {
    name: 'Shree Ganesh Polymers',
    businessType: 'MANUFACTURER',
    yearEstablished: 2004,
    gstNumber: '24aaacs1234a1z5',
    isExporter: true,
    exportCountries: ['UAE', 'Kenya'],
    contactPerson: 'Ramesh Patel',
    phone: '98250 12345',
    city: 'Ahmedabad',
    state: 'Gujarat',
    pincode: '382445',
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    await resetDatabase(ctx.prisma);
    const p = ctx.prisma;

    const industrial = await p.category.create({
      data: { name: 'Industrial Supplies', slug: 'industrial-supplies' },
    });
    const plastics = await p.category.create({
      data: {
        name: 'Plastic Raw Materials',
        slug: 'plastic-raw-materials',
        parentId: industrial.id,
        specTemplate: ['Grade', 'MFI', 'Packaging'],
      },
    });
    ids.industrial = industrial.id;
    ids.plastics = plastics.id;

    const rival = await p.company.create({
      data: {
        owner: {
          create: {
            email: 'owner@rival.example',
            name: 'Sunil Shah',
            role: 'SELLER',
            emailVerified: new Date(),
          },
        },
        name: 'Rival Plastics',
        slug: 'rival-plastics',
        businessType: 'TRADER',
        city: 'Surat',
        state: 'Gujarat',
        status: 'APPROVED',
        products: {
          create: {
            name: 'LLDPE Film Grade',
            slug: 'lldpe-film-grade-surat',
            categoryId: plastics.id,
            status: 'ACTIVE',
            priceMin: 98,
          },
        },
      },
      include: { products: true },
    });
    ids.rivalCompany = rival.id;
    ids.rivalProduct = rival.products[0]?.id ?? '';

    // A requirement in the seller's future category, for the overview's open-lead count.
    await p.requirement.create({
      data: {
        title: 'Need HDPE granules, 10 tonnes',
        categoryId: plastics.id,
        status: 'OPEN',
        contactName: 'Anita Rao',
        contactEmail: 'anita@buyer.example',
      },
    });

    [tokens.seller, tokens.buyer, tokens.rival] = await Promise.all([
      signIn('ramesh@ganesh.example'),
      signIn('priya@buyer.example'),
      signIn('owner@rival.example'),
    ]);
  });

  afterAll(async () => {
    await ctx?.app.close();
  });

  beforeEach(() => ctx.jobs.clear());

  describe('onboarding', () => {
    it('keeps seller endpoints closed to buyers', async () => {
      const res = await http().get('/api/v1/seller/company').set(bearer(tokens.seller)).expect(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('creates a PENDING company and returns a SELLER access token', async () => {
      const res = await http()
        .post('/api/v1/seller/company')
        .set(bearer(tokens.seller))
        .send(onboarding)
        .expect(201);
      const { company, accessToken } = res.body.data;
      expect(company).toMatchObject({
        name: 'Shree Ganesh Polymers',
        slug: 'shree-ganesh-polymers',
        status: 'PENDING',
        gstNumber: '24AAACS1234A1Z5',
        gstVerified: false,
        phone: '+919825012345',
        email: 'ramesh@ganesh.example',
        exportCountries: ['UAE', 'Kenya'],
        logo: null,
      });
      expect(company.completeness.percent).toBeGreaterThan(0);
      expect(company.completeness.missing.map((m: { key: string }) => m.key)).toEqual(
        expect.arrayContaining(['logo', 'about', 'products']),
      );
      ids.company = company.id;
      tokens.seller = accessToken;

      const user = await ctx.prisma.user.findUniqueOrThrow({
        where: { email: 'ramesh@ganesh.example' },
        select: { role: true, phone: true },
      });
      expect(user).toEqual({ role: 'SELLER', phone: '+919825012345' });
      expect(ctx.jobs.notifications('ACCOUNT')).toHaveLength(1);

      await http().get('/api/v1/seller/company').set(bearer(tokens.seller)).expect(200);
      const me = await http().get('/api/v1/auth/me').set(bearer(tokens.seller)).expect(200);
      expect(me.body.data.company.slug).toBe('shree-ganesh-polymers');
    });

    it('allows one company per account', async () => {
      const res = await http()
        .post('/api/v1/seller/company')
        .set(bearer(tokens.seller))
        .send(onboarding)
        .expect(409);
      expect(res.body.error.code).toBe('COMPANY_ALREADY_EXISTS');
    });

    it('gives a same-named company a city-suffixed slug', async () => {
      const other = await signIn('kiran@ganesh-pune.example');
      const res = await http()
        .post('/api/v1/seller/company')
        .set(bearer(other))
        .send({ ...onboarding, city: 'Pune', state: 'Maharashtra', gstNumber: '' })
        .expect(201);
      expect(res.body.data.company.slug).toBe('shree-ganesh-polymers-pune');
      expect(res.body.data.company.gstNumber).toBeNull();
    });

    it('validates registrations', async () => {
      const other = await signIn('bad@example.com');
      const res = await http()
        .post('/api/v1/seller/company')
        .set(bearer(other))
        .send({ ...onboarding, gstNumber: '24ABC', pincode: '000001' })
        .expect(400);
      const paths = res.body.error.details.map((d: { path: string }) => d.path);
      expect(paths).toEqual(expect.arrayContaining(['gstNumber', 'pincode']));
    });
  });

  describe('company profile', () => {
    it('accepts the company’s own logo and cleans up the replaced one', async () => {
      const first = upload(`${root}/companies/${ids.company}/profile/logo-1`);
      const res = await http()
        .patch('/api/v1/seller/company')
        .set(bearer(tokens.seller))
        .send({ logo: first, about: 'HDPE and PP granules since 2004.' })
        .expect(200);
      expect(res.body.data.logo.url).toBe(first.url);
      expect(res.body.data.logo.thumb).toContain('/upload/c_fill');
      expect(ctx.jobs.jobs).toHaveLength(0);

      const second = upload(`${root}/companies/${ids.company}/profile/logo-2`);
      await http()
        .patch('/api/v1/seller/company')
        .set(bearer(tokens.seller))
        .send({ logo: second })
        .expect(200);
      expect(ctx.jobs.jobs).toEqual([
        {
          queue: 'media',
          name: 'media.delete',
          data: { publicId: first.publicId, resourceType: 'image' },
        },
      ]);
    });

    it('rejects images from someone else’s folder', async () => {
      const res = await http()
        .patch('/api/v1/seller/company')
        .set(bearer(tokens.seller))
        .send({ banner: upload(`${root}/companies/${ids.rivalCompany}/profile/banner`) })
        .expect(403);
      expect(res.body.error.code).toBe('MEDIA_FORBIDDEN');
    });

    it('drops the GST badge when the GSTIN changes', async () => {
      await ctx.prisma.company.update({ where: { id: ids.company }, data: { gstVerified: true } });
      const res = await http()
        .patch('/api/v1/seller/company')
        .set(bearer(tokens.seller))
        .send({ gstNumber: '24AAACS1234A2Z4' })
        .expect(200);
      expect(res.body.data.gstVerified).toBe(false);
    });
  });

  describe('products', () => {
    it('lists only subcategories, with spec suggestions', async () => {
      const res = await http()
        .get('/api/v1/seller/categories')
        .set(bearer(tokens.seller))
        .expect(200);
      expect(res.body.data).toEqual([
        {
          id: ids.plastics,
          name: 'Plastic Raw Materials',
          slug: 'plastic-raw-materials',
          parent: { id: ids.industrial, name: 'Industrial Supplies', slug: 'industrial-supplies' },
          specTemplate: ['Grade', 'MFI', 'Packaging'],
        },
      ]);
    });

    it('refuses top-level categories and foreign images', async () => {
      const parent = await http()
        .post('/api/v1/seller/products')
        .set(bearer(tokens.seller))
        .send({ name: 'HDPE Granules', categoryId: ids.industrial })
        .expect(400);
      expect(parent.body.error.code).toBe('CATEGORY_NOT_SELECTABLE');

      const foreign = await http()
        .post('/api/v1/seller/products')
        .set(bearer(tokens.seller))
        .send({
          name: 'HDPE Granules',
          categoryId: ids.plastics,
          images: [upload(`${root}/companies/${ids.rivalCompany}/products/x`)],
        })
        .expect(403);
      expect(foreign.body.error.code).toBe('MEDIA_FORBIDDEN');
    });

    it('saves a draft, then publishes it', async () => {
      const images = [1, 2, 3].map((n) =>
        upload(`${root}/companies/${ids.company}/products/p${n}`),
      );
      const created = await http()
        .post('/api/v1/seller/products')
        .set(bearer(tokens.seller))
        .send({
          name: 'HDPE Granules',
          categoryId: ids.plastics,
          description: 'Blow-moulding grade.\nMFI 0.3.',
          priceMin: 105.5,
          priceMax: 112,
          priceUnit: 'Kg',
          moq: 1000,
          moqUnit: 'Kg',
          images,
          specs: [
            { label: 'Grade', value: 'HM' },
            { label: 'MFI', value: '0.3 g/10 min' },
          ],
        })
        .expect(201);
      expect(created.body.data).toMatchObject({
        slug: 'hdpe-granules-ahmedabad',
        status: 'DRAFT',
        publishedAt: null,
        priceMin: 105.5,
        priceMax: 112,
        category: { id: ids.plastics, specTemplate: ['Grade', 'MFI', 'Packaging'] },
        specs: [
          { label: 'Grade', value: 'HM' },
          { label: 'MFI', value: '0.3 g/10 min' },
        ],
      });
      expect(created.body.data.images.map((i: { publicId: string }) => i.publicId)).toEqual(
        images.map((i) => i.publicId),
      );
      ids.product = created.body.data.id;

      const published = await http()
        .patch(`/api/v1/seller/products/${ids.product}`)
        .set(bearer(tokens.seller))
        .send({ publish: true })
        .expect(200);
      expect(published.body.data.status).toBe('ACTIVE');
      expect(published.body.data.publishedAt).not.toBeNull();
    });

    it('hides a pending company’s products until approval', async () => {
      await http().get('/api/v1/products/hdpe-granules-ahmedabad').expect(404);
      await ctx.prisma.company.update({ where: { id: ids.company }, data: { status: 'APPROVED' } });
      await http().get('/api/v1/products/hdpe-granules-ahmedabad').expect(200);
    });

    it('replaces images and specs, deleting removed uploads', async () => {
      const keep = upload(`${root}/companies/${ids.company}/products/p3`);
      const added = upload(`${root}/companies/${ids.company}/products/p4`);
      const res = await http()
        .patch(`/api/v1/seller/products/${ids.product}`)
        .set(bearer(tokens.seller))
        .send({ images: [keep, added], specs: [{ label: 'Packaging', value: '25 kg bag' }] })
        .expect(200);
      expect(res.body.data.images.map((i: { publicId: string }) => i.publicId)).toEqual([
        keep.publicId,
        added.publicId,
      ]);
      expect(res.body.data.specs).toEqual([{ label: 'Packaging', value: '25 kg bag' }]);
      expect(res.body.data.status).toBe('ACTIVE');
      const deleted = ctx.jobs.jobs.map((job) => (job.data as { publicId: string }).publicId);
      expect(deleted.sort()).toEqual([
        `${root}/companies/${ids.company}/products/p1`,
        `${root}/companies/${ids.company}/products/p2`,
      ]);
    });

    it('checks the price range against stored values', async () => {
      const res = await http()
        .patch(`/api/v1/seller/products/${ids.product}`)
        .set(bearer(tokens.seller))
        .send({ priceMax: 50 })
        .expect(400);
      expect(res.body.error.details[0].path).toBe('priceMax');
    });

    it('sends a rejected product back to review instead of live', async () => {
      await ctx.prisma.product.update({
        where: { id: ids.product },
        data: { status: 'REJECTED', rejectionReason: 'Add a real product photo' },
      });
      await http()
        .patch(`/api/v1/seller/products/${ids.product}`)
        .set(bearer(tokens.seller))
        .send({ publish: false })
        .expect(200);
      const res = await http()
        .patch(`/api/v1/seller/products/${ids.product}`)
        .set(bearer(tokens.seller))
        .send({ publish: true })
        .expect(200);
      expect(res.body.data).toMatchObject({
        status: 'PENDING',
        rejectionReason: 'Add a real product photo',
      });
      await ctx.prisma.product.update({
        where: { id: ids.product },
        data: { status: 'ACTIVE', rejectionReason: null },
      });
    });

    it('lists, filters and isolates products per company', async () => {
      const list = await http()
        .get('/api/v1/seller/products?status=ACTIVE&q=hdpe')
        .set(bearer(tokens.seller))
        .expect(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0]).toMatchObject({ id: ids.product, image: { alt: 'HDPE Granules' } });
      expect(list.body.meta.total).toBe(1);

      const foreign = await http()
        .get(`/api/v1/seller/products/${ids.product}`)
        .set(bearer(tokens.rival))
        .expect(404);
      expect(foreign.body.error.code).toBe('PRODUCT_NOT_FOUND');
      await http()
        .delete(`/api/v1/seller/products/${ids.product}`)
        .set(bearer(tokens.rival))
        .expect(404);
    });

    it('duplicates as a draft and keeps shared images until the last copy is gone', async () => {
      const copy = await http()
        .post(`/api/v1/seller/products/${ids.product}/duplicate`)
        .set(bearer(tokens.seller))
        .expect(201);
      expect(copy.body.data).toMatchObject({ name: 'HDPE Granules (copy)', status: 'DRAFT' });
      expect(copy.body.data.slug).not.toBe('hdpe-granules-ahmedabad');
      expect(copy.body.data.images).toHaveLength(2);
      ids.copy = copy.body.data.id;

      await http()
        .delete(`/api/v1/seller/products/${ids.product}`)
        .set(bearer(tokens.seller))
        .expect(204);
      expect(ctx.jobs.jobs).toHaveLength(0);

      await http()
        .delete(`/api/v1/seller/products/${ids.copy}`)
        .set(bearer(tokens.seller))
        .expect(204);
      expect(ctx.jobs.jobs).toHaveLength(2);
    });
  });

  describe('bulk upload: photos, updates and export', () => {
    const photo = 'https://cdn.example.com/pepper-1.jpg';
    const imports = (rows: Record<string, unknown>[], dryRun = false) =>
      http()
        .post('/api/v1/seller/products/import')
        .set(bearer(tokens.seller))
        .send({ dryRun, rows })
        .expect(200);
    let bulkId = '';

    // Later tests count this seller's products: leave none behind.
    afterAll(async () => {
      if (bulkId) await ctx.prisma.product.deleteMany({ where: { id: bulkId } });
    });

    it('creates a draft and queues its photo links for the worker', async () => {
      ctx.jobs.clear();
      const res = await imports([
        {
          name: 'Bulk Pepper Grade A',
          category: 'Plastic Raw Materials',
          price_min: '640',
          brand: 'Malabar',
          specifications: 'Grade: A; Packing: 25 kg',
          image_urls: `${photo} | https://cdn.example.com/pepper-2.jpg`,
        },
      ]);
      expect(res.body.data).toMatchObject({ created: 1, updated: 0, invalid: 0 });
      const row = res.body.data.rows[0];
      expect(row).toMatchObject({ status: 'created', action: 'create', photos: 2 });
      bulkId = row.productId as string;

      const saved = await ctx.prisma.product.findUniqueOrThrow({ where: { id: bulkId } });
      expect(saved.status).toBe('DRAFT');
      const queued = ctx.jobs.jobs.filter((job) => job.name === 'product.images-import');
      expect(queued).toEqual([
        {
          queue: 'media',
          name: 'product.images-import',
          data: {
            productId: bulkId,
            companyId: ids.company,
            userId: expect.any(String),
            urls: [photo, 'https://cdn.example.com/pepper-2.jpg'],
          },
        },
      ]);
    });

    it('rejects a photo link that is not a public https address, creating nothing', async () => {
      const before = await ctx.prisma.product.count({ where: { companyId: ids.company } });
      const res = await imports([
        {
          name: 'Bad Link Product',
          category: 'plastic-raw-materials',
          image_urls: 'http://x.example.com/a.jpg',
        },
        {
          name: 'Local Link Product',
          category: 'plastic-raw-materials',
          image_urls: 'https://localhost/a.jpg',
        },
      ]);
      expect(res.body.data.rows.map((r: { status: string }) => r.status)).toEqual([
        'error',
        'error',
      ]);
      expect(res.body.data.rows[0].errors[0].field).toBe('image_urls');
      expect(await ctx.prisma.product.count({ where: { companyId: ids.company } })).toBe(before);
    });

    it('exports the products in the upload layout, with ids and without photo links', async () => {
      const res = await http()
        .get('/api/v1/seller/product-export')
        .set(bearer(tokens.seller))
        .expect(200);
      const rows = res.body.data as Record<string, string>[];
      const mine = rows.find((r) => r.id === bulkId);
      expect(mine).toEqual({
        id: bulkId,
        name: 'Bulk Pepper Grade A',
        category: 'Industrial Supplies > Plastic Raw Materials',
        type: 'Product',
        description: '',
        price_min: '640',
        price_max: '',
        price_unit: '',
        moq: '',
        moq_unit: '',
        brand: 'Malabar',
        specifications: 'Grade: A; Packing: 25 kg',
        status: 'DRAFT',
      });
      expect(rows.some((r) => r.id === ids.rivalProduct)).toBe(false);
      expect(res.body.meta).toMatchObject({ total: rows.length, limit: 50 });
    });

    it('updates an exported row, leaving blank cells, status and photos alone', async () => {
      ctx.jobs.clear();
      await ctx.prisma.product.update({
        where: { id: bulkId },
        data: { status: 'ACTIVE', publishedAt: new Date() },
      });
      const exported = await http()
        .get('/api/v1/seller/product-export')
        .set(bearer(tokens.seller))
        .expect(200);
      const row = (exported.body.data as Record<string, string>[]).find((r) => r.id === bulkId)!;
      const res = await imports([
        { ...row, price_min: '655', brand: '', description: 'Sun dried.' },
      ]);
      expect(res.body.data).toMatchObject({ created: 0, updated: 1, invalid: 0 });
      expect(res.body.data.rows[0]).toMatchObject({
        status: 'updated',
        action: 'update',
        productId: bulkId,
      });

      const after = await ctx.prisma.product.findUniqueOrThrow({ where: { id: bulkId } });
      expect(Number(after.priceMin)).toBe(655);
      expect(after.brand).toBe('Malabar'); // blank cell: unchanged
      expect(after.description).toBe('Sun dried.');
      expect(after.status).toBe('ACTIVE'); // an upload never publishes or unpublishes
      expect(ctx.jobs.jobs.filter((job) => job.name === 'product.images-import')).toHaveLength(0);
    });

    it('refuses to touch another sellers product', async () => {
      const res = await imports([{ id: ids.rivalProduct, brand: 'Hijacked' }]);
      expect(res.body.data.rows[0]).toMatchObject({
        status: 'error',
        errors: [{ field: 'id', message: 'This id is not one of your products' }],
      });
      const rival = await ctx.prisma.product.findUniqueOrThrow({ where: { id: ids.rivalProduct } });
      expect(rival.brand).not.toBe('Hijacked');
    });

    it('a dry run of an update changes nothing', async () => {
      const res = await imports([{ id: bulkId, price_min: '1' }], true);
      expect(res.body.data.rows[0]).toMatchObject({ status: 'ok', action: 'update' });
      const after = await ctx.prisma.product.findUniqueOrThrow({ where: { id: bulkId } });
      expect(Number(after.priceMin)).toBe(655);
    });

    it('needs a seller account for the export', async () => {
      await http().get('/api/v1/seller/product-export').expect(401);
      await http().get('/api/v1/seller/product-export').set(bearer(tokens.buyer)).expect(403);
    });
  });

  describe('overview', () => {
    it('summarises the seller’s workspace', async () => {
      await http()
        .post('/api/v1/seller/products')
        .set(bearer(tokens.seller))
        .send({ name: 'PP Homopolymer', categoryId: ids.plastics, publish: true })
        .expect(201);
      const res = await http()
        .get('/api/v1/seller/overview')
        .set(bearer(tokens.seller))
        .expect(200);
      expect(res.body.data).toMatchObject({
        company: { id: ids.company, status: 'APPROVED' },
        stats: {
          products: { total: 1, active: 1, draft: 0 },
          enquiriesThisMonth: 0,
          openLeads: 1,
          quotesSentThisMonth: 0,
        },
        rating: { average: 0, count: 0 },
        latestEnquiries: [],
      });
      expect(res.body.data.completeness.missing.map((m: { key: string }) => m.key)).not.toContain(
        'products',
      );
    });
  });

  describe('saved items', () => {
    it('saves idempotently and lists live items only', async () => {
      for (let i = 0; i < 2; i += 1) {
        const res = await http()
          .put(`/api/v1/users/me/saved/products/${ids.rivalProduct}`)
          .set(bearer(tokens.buyer))
          .expect(200);
        expect(res.body.data).toEqual({ saved: true });
      }
      await http()
        .put(`/api/v1/users/me/saved/companies/${ids.rivalCompany}`)
        .set(bearer(tokens.buyer))
        .expect(200);

      const saved = await http()
        .get('/api/v1/users/me/saved?type=products')
        .set(bearer(tokens.buyer))
        .expect(200);
      expect(saved.body.data).toHaveLength(1);
      expect(saved.body.data[0]).toMatchObject({
        product: { id: ids.rivalProduct, company: { name: 'Rival Plastics' } },
        company: null,
      });

      const companies = await http()
        .get('/api/v1/users/me/saved?type=companies')
        .set(bearer(tokens.buyer))
        .expect(200);
      expect(companies.body.data[0].company.slug).toBe('rival-plastics');

      const idsRes = await http()
        .get('/api/v1/users/me/saved/ids')
        .set(bearer(tokens.buyer))
        .expect(200);
      expect(idsRes.body.data).toEqual({
        productIds: [ids.rivalProduct],
        companyIds: [ids.rivalCompany],
      });

      // Hidden once the product is no longer live.
      await ctx.prisma.product.update({
        where: { id: ids.rivalProduct },
        data: { status: 'DRAFT' },
      });
      const hidden = await http()
        .get('/api/v1/users/me/saved?type=products')
        .set(bearer(tokens.buyer))
        .expect(200);
      expect(hidden.body.meta.total).toBe(0);
      await ctx.prisma.product.update({
        where: { id: ids.rivalProduct },
        data: { status: 'ACTIVE' },
      });
    });

    it('refuses unknown targets and unsaves', async () => {
      const missing = await http()
        .put('/api/v1/users/me/saved/products/does-not-exist')
        .set(bearer(tokens.buyer))
        .expect(404);
      expect(missing.body.error.code).toBe('PRODUCT_NOT_FOUND');
      await http()
        .put(`/api/v1/users/me/saved/widgets/${ids.rivalProduct}`)
        .set(bearer(tokens.buyer))
        .expect(400);

      await http()
        .delete(`/api/v1/users/me/saved/products/${ids.rivalProduct}`)
        .set(bearer(tokens.buyer))
        .expect(204);
      await http()
        .delete(`/api/v1/users/me/saved/products/${ids.rivalProduct}`)
        .set(bearer(tokens.buyer))
        .expect(204);
      const after = await http()
        .get('/api/v1/users/me/saved/ids')
        .set(bearer(tokens.buyer))
        .expect(200);
      expect(after.body.data.productIds).toEqual([]);
    });

    it('requires sign-in', async () => {
      await http().get('/api/v1/users/me/saved').expect(401);
    });
  });
});
