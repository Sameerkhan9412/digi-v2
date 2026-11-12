import { type Home } from '@digimart/shared';
import { HOME_CACHE_KEY } from '../src/cms/cms.service';
import { CategoriesService } from '../src/catalog/categories.service';
import { RedisService } from '../src/redis/redis.service';
import request from 'supertest';
import { createTestApp, resetDatabase, type TestContext } from './utils';

/**
 * Catalogue, companies, search and CMS against a real PostgreSQL (full-text, trigram,
 * triggers from the 20261109120000_search migration).
 */
describe('Catalogue (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());
  const ids: Record<string, string> = {};

  async function signIn(email: string): Promise<string> {
    await http().post('/api/v1/auth/otp/request').send({ email }).expect(202);
    const res = await http()
      .post('/api/v1/auth/otp/verify')
      .send({ email, code: ctx.mail.lastCodeFor(email) })
      .expect(200);
    return (res.body as { data: { accessToken: string } }).data.accessToken;
  }

  beforeAll(async () => {
    ctx = await createTestApp();
    await resetDatabase(ctx.prisma);
    await ctx.prisma.$executeRawUnsafe(
      'TRUNCATE "Banner", "Brand", "Testimonial", "SiteStat", "CmsPage", "Requirement", "Review" RESTART IDENTITY CASCADE',
    );
    await ctx.app.get(CategoriesService).invalidate();
    await ctx.app.get(RedisService).client.del(HOME_CACHE_KEY);
    const p = ctx.prisma;

    const food = await p.category.create({
      data: { name: 'Food & Agriculture', slug: 'food-and-agriculture', isTrending: true },
    });
    const spices = await p.category.create({
      data: { name: 'Spices', slug: 'spices', parentId: food.id, specTemplate: ['Origin'] },
    });
    const rice = await p.category.create({
      data: { name: 'Rice', slug: 'rice', parentId: food.id },
    });
    ids.spices = spices.id;

    const kerala = await p.company.create({
      data: {
        owner: { create: { email: 'owner@kerala.example', role: 'SELLER' } },
        name: 'Kerala Spice Traders',
        slug: 'kerala-spice-traders',
        businessType: 'TRADER',
        city: 'Kochi',
        state: 'Kerala',
        status: 'APPROVED',
        isVerified: true,
        isExporter: true,
        exportCountries: ['UAE', 'UK'],
        phone: '+919000020104',
        email: 'sales@kerala.example',
        panNumber: 'AAGFK3390J',
        about: 'Cardamom and pepper from Idukki growers.',
      },
    });
    const haryana = await p.company.create({
      data: {
        owner: { create: { email: 'owner@haryana.example', role: 'SELLER' } },
        name: 'Haryana Agro Foods',
        slug: 'haryana-agro-foods',
        businessType: 'MANUFACTURER',
        city: 'Karnal',
        state: 'Haryana',
        status: 'APPROVED',
      },
    });
    await p.company.create({
      data: {
        owner: { create: { email: 'owner@pending.example', role: 'SELLER' } },
        name: 'Pending Spice Co',
        slug: 'pending-spice-co',
        businessType: 'TRADER',
        city: 'Kochi',
        state: 'Kerala',
        status: 'PENDING',
        products: {
          create: {
            name: 'Hidden Cardamom',
            slug: 'hidden-cardamom',
            categoryId: spices.id,
            status: 'ACTIVE',
          },
        },
      },
    });
    ids.keralaCompany = kerala.id;

    const cardamom = await p.product.create({
      data: {
        companyId: kerala.id,
        categoryId: spices.id,
        name: 'Green Cardamom 8 mm Bold',
        slug: 'green-cardamom-8mm',
        description: 'Hand-sorted bold cardamom with intense aroma.',
        priceMin: 2350,
        priceMax: 2600,
        priceUnit: 'Kg',
        status: 'ACTIVE',
        isFeatured: true,
        publishedAt: new Date(),
        images: {
          create: [
            {
              url: 'https://res.cloudinary.com/demo/image/upload/samples/food/spices.jpg',
              sortOrder: 0,
            },
          ],
        },
        specs: { create: [{ label: 'Origin', value: 'Idukki', sortOrder: 0 }] },
      },
    });
    ids.cardamom = cardamom.id;
    await p.product.create({
      data: {
        companyId: kerala.id,
        categoryId: spices.id,
        name: 'Malabar Black Pepper',
        slug: 'malabar-black-pepper',
        priceMin: 640,
        priceUnit: 'Kg',
        status: 'ACTIVE',
        views: 50,
      },
    });
    await p.product.create({
      data: {
        companyId: kerala.id,
        categoryId: spices.id,
        name: 'Draft Cloves',
        slug: 'draft-cloves',
        status: 'DRAFT',
      },
    });
    const basmati = await p.product.create({
      data: {
        companyId: haryana.id,
        categoryId: rice.id,
        name: '1121 Steam Basmati Rice',
        slug: 'basmati-1121',
        priceMin: 88,
        priceMax: 102,
        priceUnit: 'Kg',
        status: 'ACTIVE',
      },
    });
    await p.product.create({
      data: {
        companyId: haryana.id,
        categoryId: spices.id,
        name: 'Turmeric Powder',
        slug: 'turmeric-powder',
        priceMin: 145,
        status: 'ACTIVE',
      },
    });
    ids.basmati = basmati.id;

    await p.requirement.create({
      data: {
        title: 'Need 2000 kg Basmati Rice',
        categoryId: rice.id,
        city: 'Mumbai',
        contactName: 'Priya',
        contactEmail: 'priya@buyer.example',
        contactPhone: '+919000010100',
      },
    });
    await p.requirement.create({
      data: {
        title: 'Spam lead',
        status: 'SPAM',
        contactName: 'X',
        contactEmail: 'x@spam.example',
      },
    });
    await p.banner.create({
      data: {
        title: 'Find verified suppliers',
        image: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
      },
    });
    await p.siteStat.create({ data: { key: 'products', label: 'Products', value: '10L+' } });
    await p.cmsPage.create({ data: { slug: 'about', title: 'About', body: '# About' } });
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  describe('categories', () => {
    it('returns detail with breadcrumb and product counts (active + approved only)', async () => {
      const res = await http().get('/api/v1/categories/spices').expect(200);
      expect(res.body.data).toMatchObject({
        slug: 'spices',
        breadcrumb: [{ slug: 'food-and-agriculture' }, { slug: 'spices' }],
        specTemplate: ['Origin'],
        productCount: 3,
      });
      const parent = await http().get('/api/v1/categories/food-and-agriculture').expect(200);
      expect(parent.body.data.children).toEqual(
        expect.arrayContaining([expect.objectContaining({ slug: 'rice', productCount: 1 })]),
      );
      await http().get('/api/v1/categories/nope').expect(404);
    });
  });

  describe('products', () => {
    it('lists only active products of approved sellers, including subcategories', async () => {
      const res = await http()
        .get('/api/v1/products?category=food-and-agriculture&limit=50')
        .expect(200);
      const slugs = (res.body.data as { slug: string }[]).map((p) => p.slug);
      expect(slugs).toEqual(
        expect.arrayContaining([
          'green-cardamom-8mm',
          'malabar-black-pepper',
          'basmati-1121',
          'turmeric-powder',
        ]),
      );
      expect(slugs).not.toContain('draft-cloves');
      expect(slugs).not.toContain('hidden-cardamom');
      expect(res.body.meta).toMatchObject({ total: 4, page: 1, pageCount: 1, nextCursor: null });
    });

    it('filters by price, city and verified, and sorts by price', async () => {
      const res = await http().get('/api/v1/products?priceMax=700&sort=price_asc').expect(200);
      expect((res.body.data as { slug: string }[]).map((p) => p.slug)).toEqual([
        'basmati-1121',
        'turmeric-powder',
        'malabar-black-pepper',
      ]);
      const kochi = await http().get('/api/v1/products?city=kochi&verified=true').expect(200);
      expect(kochi.body.meta.total).toBe(2);
    });

    it('paginates with cursors and page numbers', async () => {
      const first = await http().get('/api/v1/products?limit=2&sort=newest').expect(200);
      expect(first.body.meta).toMatchObject({ total: 4, pageCount: 2 });
      const second = await http()
        .get(`/api/v1/products?limit=2&sort=newest&cursor=${first.body.meta.nextCursor}`)
        .expect(200);
      const byPage = await http().get('/api/v1/products?limit=2&sort=newest&page=2').expect(200);
      expect(second.body.data).toEqual(byPage.body.data);
      expect(second.body.meta.nextCursor).toBeNull();
      const bad = await http().get('/api/v1/products?cursor=garbage').expect(400);
      expect(bad.body.error.code).toBe('INVALID_CURSOR');
    });

    it('returns detail with variants, specs, breakdown and masked seller contacts', async () => {
      const res = await http().get('/api/v1/products/green-cardamom-8mm').expect(200);
      const product = res.body.data;
      expect(product).toMatchObject({
        name: 'Green Cardamom 8 mm Bold',
        priceMin: 2350,
        priceMax: 2600,
        specs: [{ label: 'Origin', value: 'Idukki' }],
        breadcrumb: [{ slug: 'food-and-agriculture' }, { slug: 'spices' }],
        rating: { average: 0, count: 0, breakdown: [0, 0, 0, 0, 0] },
        company: {
          slug: 'kerala-spice-traders',
          contact: { phoneMasked: '+91 90XXX XXX04', emailMasked: 's****@kerala.example' },
        },
      });
      expect(product.images[0].thumb).toContain('/upload/c_fill,g_auto,w_200,h_200');
      expect(JSON.stringify(product)).not.toContain('9000020104');
      await http().get('/api/v1/products/draft-cloves').expect(404);
      await http().get('/api/v1/products/hidden-cardamom').expect(404);
    });

    it('suggests similar products from other sellers first', async () => {
      const res = await http().get(`/api/v1/products/${ids.cardamom}/similar?limit=4`).expect(200);
      const similar = res.body.data.similar as { slug: string; company: { slug: string } }[];
      expect(similar[0]?.company.slug).toBe('haryana-agro-foods');
      expect(similar.map((p) => p.slug)).not.toContain('green-cardamom-8mm');
      expect((res.body.data.fromSameSeller as { slug: string }[]).map((p) => p.slug)).toEqual([
        'malabar-black-pepper',
      ]);
    });

    it('counts a view once per visitor', async () => {
      await http()
        .post(`/api/v1/products/${ids.basmati}/views`)
        .set('user-agent', 'e2e-a')
        .expect(204);
      await http()
        .post(`/api/v1/products/${ids.basmati}/views`)
        .set('user-agent', 'e2e-a')
        .expect(204);
      await http()
        .post(`/api/v1/products/${ids.basmati}/views`)
        .set('user-agent', 'e2e-b')
        .expect(204);
      const product = await ctx.prisma.product.findUniqueOrThrow({
        where: { id: ids.basmati },
        select: { views: true },
      });
      expect(product.views).toBe(2);
    });
  });

  describe('reviews', () => {
    it('lets a signed-in buyer review once and updates the rating', async () => {
      const token = await signIn('reviewer@buyer.example');
      await ctx.prisma.user.update({
        where: { email: 'reviewer@buyer.example' },
        data: { name: 'Priya Sharma' },
      });
      const created = await http()
        .post(`/api/v1/products/${ids.cardamom}/reviews`)
        .set('authorization', `Bearer ${token}`)
        .send({
          rating: 4,
          title: 'Good aroma',
          comment: 'Fresh stock, packed well and delivered on time.',
        })
        .expect(201);
      expect(created.body.data).toMatchObject({ rating: 4, authorName: 'Priya S.' });

      const again = await http()
        .post(`/api/v1/products/${ids.cardamom}/reviews`)
        .set('authorization', `Bearer ${token}`)
        .send({ rating: 5, comment: 'Second attempt at a review.' })
        .expect(409);
      expect(again.body.error.code).toBe('REVIEW_ALREADY_EXISTS');

      const list = await http().get(`/api/v1/products/${ids.cardamom}/reviews`).expect(200);
      expect(list.body.meta.total).toBe(1);
      const detail = await http().get('/api/v1/products/green-cardamom-8mm').expect(200);
      expect(detail.body.data.rating).toMatchObject({
        average: 4,
        count: 1,
        breakdown: [0, 0, 0, 1, 0],
      });
      const company = await http()
        .get('/api/v1/companies/kerala-spice-traders/reviews')
        .expect(200);
      expect(company.body.data[0].product).toEqual({
        name: 'Green Cardamom 8 mm Bold',
        slug: 'green-cardamom-8mm',
      });
    });

    it('requires sign-in and valid input, and blocks reviewing your own product', async () => {
      await http()
        .post(`/api/v1/products/${ids.cardamom}/reviews`)
        .send({ rating: 5, comment: 'Anonymous review text' })
        .expect(401);
      const owner = await signIn('owner@kerala.example');
      const own = await http()
        .post(`/api/v1/products/${ids.cardamom}/reviews`)
        .set('authorization', `Bearer ${owner}`)
        .send({ rating: 5, comment: 'Our cardamom is the best.' })
        .expect(403);
      expect(own.body.error.code).toBe('CANNOT_REVIEW_OWN_PRODUCT');
      const buyer = await signIn('another@buyer.example');
      const invalid = await http()
        .post(`/api/v1/products/${ids.basmati}/reviews`)
        .set('authorization', `Bearer ${buyer}`)
        .send({ rating: 6, comment: 'short' })
        .expect(400);
      expect((invalid.body.error.details as { path: string }[]).map((d) => d.path).sort()).toEqual([
        'comment',
        'rating',
      ]);
    });
  });

  describe('companies', () => {
    it('returns a profile without PAN and with masked contacts and category counts', async () => {
      const res = await http().get('/api/v1/companies/kerala-spice-traders').expect(200);
      expect(res.body.data).toMatchObject({
        name: 'Kerala Spice Traders',
        productCount: 2,
        isExporter: true,
        exportCountries: ['UAE', 'UK'],
        categories: [{ slug: 'spices', count: 2 }],
        contact: { emailMasked: 's****@kerala.example' },
      });
      expect(JSON.stringify(res.body.data)).not.toContain('AAGFK3390J');
      await http().get('/api/v1/companies/pending-spice-co').expect(404);
    });

    it('lists company products and filters exporters by country', async () => {
      const products = await http()
        .get('/api/v1/companies/kerala-spice-traders/products')
        .expect(200);
      expect(products.body.meta.total).toBe(2);
      const exporters = await http()
        .get('/api/v1/companies?exporter=true&exportCountry=uae')
        .expect(200);
      expect((exporters.body.data as { slug: string }[]).map((c) => c.slug)).toEqual([
        'kerala-spice-traders',
      ]);
    });
  });

  describe('search', () => {
    it('finds products by stemmed full text and tolerates typos', async () => {
      const stemmed = await http().get('/api/v1/search?type=products&q=cardamoms').expect(200);
      expect(stemmed.body.data.type).toBe('products');
      expect((stemmed.body.data.items as { slug: string }[])[0]?.slug).toBe('green-cardamom-8mm');
      const typo = await http().get('/api/v1/search?q=basmatti').expect(200);
      expect((typo.body.data.items as { slug: string }[]).map((p) => p.slug)).toContain(
        'basmati-1121',
      );
    });

    it('returns facets for the filter sidebar', async () => {
      const res = await http().get('/api/v1/search?type=products').expect(200);
      expect(res.body.data.facets.categories).toEqual(
        expect.arrayContaining([{ value: 'spices', label: 'Spices', count: 3 }]),
      );
      expect(res.body.data.facets.businessTypes).toEqual(
        expect.arrayContaining([expect.objectContaining({ value: 'TRADER', label: 'Trader' })]),
      );
    });

    it('searches companies and open buy leads without contact details', async () => {
      const companies = await http().get('/api/v1/search?type=companies&q=kerala').expect(200);
      expect((companies.body.data.items as { slug: string }[])[0]?.slug).toBe(
        'kerala-spice-traders',
      );
      const leads = await http().get('/api/v1/search?type=buy-leads&q=basmati').expect(200);
      expect(leads.body.meta.total).toBe(1);
      expect(JSON.stringify(leads.body.data)).not.toContain('priya@buyer.example');
      const all = await http().get('/api/v1/buy-leads').expect(200);
      expect(all.body.meta.total).toBe(1);
    });

    it('suggests products, categories and companies after two characters', async () => {
      const res = await http().get('/api/v1/search/suggest?q=spi').expect(200);
      expect(res.body.data.categories).toEqual(
        expect.arrayContaining([{ name: 'Spices', slug: 'spices' }]),
      );
      expect(res.body.data.companies[0]).toMatchObject({
        slug: 'kerala-spice-traders',
        city: 'Kochi',
      });
      await http().get('/api/v1/search/suggest?q=s').expect(400);
    });
  });

  describe('cms', () => {
    it('returns every homepage block in one call', async () => {
      const res = await http().get('/api/v1/home').expect(200);
      const home = (res.body as { data: Home }).data;
      expect(home.banners[0]?.image.card).toContain('/upload/c_fill');
      expect(home.stats).toEqual([{ key: 'products', label: 'Products', value: '10L+' }]);
      expect(home.trendingCategories.map((c: { slug: string }) => c.slug)).toEqual([
        'food-and-agriculture',
      ]);
      expect(home.browseCategories[0]?.children.length).toBe(2);
      expect(home.featuredProducts.map((p: { slug: string }) => p.slug)).toEqual([
        'green-cardamom-8mm',
      ]);
      expect(home.latestBuyLeads).toHaveLength(1);
      expect(home.topExporters.map((c: { slug: string }) => c.slug)).toEqual([
        'kerala-spice-traders',
      ]);
      expect(home.topCities[0]).toMatchObject({ companyCount: 1 });
    });

    it('serves CMS pages', async () => {
      const res = await http().get('/api/v1/pages/about').expect(200);
      expect(res.body.data).toMatchObject({ slug: 'about', title: 'About' });
      const missing = await http().get('/api/v1/pages/nope').expect(404);
      expect(missing.body.error.code).toBe('PAGE_NOT_FOUND');
    });
  });
});
