import request from 'supertest';
import { createTestApp, resetDatabase, type TestContext } from './utils';

/**
 * Admin back office against real PostgreSQL + Redis: role guards (token + live database
 * check), seller and product moderation with notifications, the category tree editor, the
 * homepage CMS and FAQs, buy-lead and review moderation, user blocking (immediate sign-out)
 * and role changes, all recorded in the audit log.
 */
describe('Admin (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const cmsUpload = (name: string) => {
    const publicId = `digimart360/development/cms/2026-11/${name}`;
    return {
      url: `https://res.cloudinary.com/e2e-cloud/image/upload/v1712345678/${publicId}.jpg`,
      publicId,
    };
  };

  const tokens = { admin: '', admin2: '', buyer: '', seller: '' };
  const ids = {
    admin2: '',
    buyer: '',
    seller: '',
    pendingCompany: '',
    approvedCompany: '',
    pendingProduct: '',
    draftProduct: '',
    top: '',
    leaf: '',
    guestLead: '',
    review: '',
  };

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
    const p = ctx.prisma;
    await p.$executeRawUnsafe(
      'TRUNCATE "AdminAuditLog", "FaqItem", "Banner", "Brand", "Testimonial", "SiteStat", "CmsPage" CASCADE',
    );

    await p.user.create({
      data: {
        email: 'admin@e2e.example',
        name: 'Asha Admin',
        role: 'ADMIN',
        emailVerified: new Date(),
      },
    });
    ids.admin2 = (
      await p.user.create({
        data: { email: 'admin2@e2e.example', name: 'Second Admin', role: 'ADMIN' },
      })
    ).id;
    ids.buyer = (
      await p.user.create({
        data: { email: 'buyer@e2e.example', name: 'Priya Buyer', role: 'BUYER' },
      })
    ).id;

    const top = await p.category.create({ data: { name: 'Home Decor', slug: 'home-decor' } });
    const leaf = await p.category.create({
      data: { name: 'Brass Items', slug: 'brass-items', parentId: top.id },
    });
    ids.top = top.id;
    ids.leaf = leaf.id;

    const approved = await p.company.create({
      data: {
        owner: {
          create: { email: 'owner@approved.example', name: 'Live Seller', role: 'SELLER' },
        },
        name: 'Moradabad Brass House',
        slug: 'moradabad-brass-house',
        businessType: 'MANUFACTURER',
        city: 'Moradabad',
        state: 'Uttar Pradesh',
        status: 'APPROVED',
        products: {
          create: [
            {
              name: 'Brass Diya Set',
              slug: 'brass-diya-set',
              categoryId: leaf.id,
              status: 'PENDING',
              rejectionReason: 'Add a price',
            },
            { name: 'Brass Bell Draft', slug: 'brass-bell-draft', categoryId: leaf.id },
          ],
        },
      },
      include: { products: true, owner: true },
    });
    ids.approvedCompany = approved.id;
    ids.seller = approved.ownerId;
    ids.pendingProduct = approved.products.find((x) => x.slug === 'brass-diya-set')!.id;
    ids.draftProduct = approved.products.find((x) => x.slug === 'brass-bell-draft')!.id;

    const pending = await p.company.create({
      data: {
        owner: { create: { email: 'owner@pending.example', name: 'New Seller', role: 'SELLER' } },
        name: 'Jodhpur Wood Arts',
        slug: 'jodhpur-wood-arts',
        businessType: 'MANUFACTURER',
        city: 'Jodhpur',
        state: 'Rajasthan',
      },
    });
    ids.pendingCompany = pending.id;

    ids.guestLead = (
      await p.requirement.create({
        data: {
          title: 'Need 500 brass lamps',
          contactName: 'Guest Buyer',
          contactEmail: 'guest@e2e.example',
          status: 'PENDING',
        },
      })
    ).id;

    const liveProduct = await p.product.create({
      data: {
        companyId: approved.id,
        categoryId: leaf.id,
        name: 'Brass Urli Bowl',
        slug: 'brass-urli-bowl',
        status: 'ACTIVE',
      },
    });
    ids.review = (
      await p.review.create({
        data: {
          productId: liveProduct.id,
          userId: ids.buyer,
          rating: 1,
          comment: 'Spam spam spam visit my site',
        },
      })
    ).id;

    await p.cmsPage.create({
      data: { slug: 'about', title: 'About', body: '# About\n\nOriginal text for the page.' },
    });

    tokens.admin = await signIn('admin@e2e.example');
    tokens.admin2 = await signIn('admin2@e2e.example');
    tokens.buyer = await signIn('buyer@e2e.example');
    tokens.seller = await signIn('owner@approved.example');
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  beforeEach(() => ctx.jobs.clear());

  describe('access', () => {
    it('rejects guests and non-admins', async () => {
      await http().get('/api/v1/admin/dashboard').expect(401);
      const res = await http().get('/api/v1/admin/dashboard').set(bearer(tokens.buyer)).expect(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
      await http().get('/api/v1/admin/users').set(bearer(tokens.seller)).expect(403);
    });

    it('serves the dashboard with queue counts', async () => {
      const res = await http().get('/api/v1/admin/dashboard').set(bearer(tokens.admin)).expect(200);
      const data = res.body.data;
      expect(data.sellers.pending).toBe(1);
      expect(data.products.pending).toBe(1);
      expect(data.requirements.pending).toBe(1);
      expect(data.users.total).toBeGreaterThanOrEqual(5);
    });
  });

  describe('sellers', () => {
    it('lists the approval queue oldest first and shows full details', async () => {
      const res = await http()
        .get('/api/v1/admin/companies?status=PENDING&sort=oldest')
        .set(bearer(tokens.admin))
        .expect(200);
      expect(res.body.data.map((c: { slug: string }) => c.slug)).toEqual(['jodhpur-wood-arts']);
      expect(res.body.meta.total).toBe(1);

      const detail = await http()
        .get(`/api/v1/admin/companies/${ids.pendingCompany}`)
        .set(bearer(tokens.admin))
        .expect(200);
      expect(detail.body.data.owner.email).toBe('owner@pending.example');
      expect(detail.body.data.completeness.percent).toBeGreaterThanOrEqual(0);
    });

    it('needs a reason to reject, then approves and notifies the seller', async () => {
      const missing = await http()
        .post(`/api/v1/admin/companies/${ids.pendingCompany}/moderate`)
        .set(bearer(tokens.admin))
        .send({ action: 'reject' })
        .expect(400);
      expect(missing.body.error.details[0].path).toBe('reason');

      await http()
        .post(`/api/v1/admin/companies/${ids.pendingCompany}/moderate`)
        .set(bearer(tokens.admin))
        .send({ action: 'reject', reason: 'GST certificate is unreadable' })
        .expect(200);
      expect(ctx.jobs.notifications('ACCOUNT')[0]?.body).toContain('GST certificate');

      // Editing the profile sends a rejected application back to the queue.
      const owner = await signIn('owner@pending.example');
      const edited = await http()
        .patch('/api/v1/seller/company')
        .set(bearer(owner))
        .send({ about: 'Updated story with a clear GST certificate.' })
        .expect(200);
      expect(edited.body.data.status).toBe('PENDING');
      expect(edited.body.data.statusReason).toBe('GST certificate is unreadable');

      const approved = await http()
        .post(`/api/v1/admin/companies/${ids.pendingCompany}/moderate`)
        .set(bearer(tokens.admin))
        .send({ action: 'approve' })
        .expect(200);
      expect(approved.body.data.status).toBe('APPROVED');
      expect(approved.body.data.statusReason).toBeNull();
      await http().get('/api/v1/companies/jodhpur-wood-arts').expect(200);

      const again = await http()
        .post(`/api/v1/admin/companies/${ids.pendingCompany}/moderate`)
        .set(bearer(tokens.admin))
        .send({ action: 'approve' })
        .expect(409);
      expect(again.body.error.code).toBe('INVALID_STATUS_TRANSITION');
    });

    it('suspends a live seller, hiding the profile', async () => {
      await http()
        .post(`/api/v1/admin/companies/${ids.pendingCompany}/moderate`)
        .set(bearer(tokens.admin))
        .send({ action: 'suspend', reason: 'Repeated buyer complaints' })
        .expect(200);
      await http().get('/api/v1/companies/jodhpur-wood-arts').expect(404);
    });

    it('sets badges, and refuses GST-verified without a GSTIN', async () => {
      const gst = await http()
        .patch(`/api/v1/admin/companies/${ids.approvedCompany}`)
        .set(bearer(tokens.admin))
        .send({ gstVerified: true })
        .expect(409);
      expect(gst.body.error.code).toBe('GSTIN_REQUIRED');

      const res = await http()
        .patch(`/api/v1/admin/companies/${ids.approvedCompany}`)
        .set(bearer(tokens.admin))
        .send({ isVerified: true, isPremium: true })
        .expect(200);
      expect(res.body.data).toMatchObject({ isVerified: true, isPremium: true });
      expect(res.body.data.verifiedAt).not.toBeNull();
    });
  });

  describe('products', () => {
    it('rejects with a reason, approves and clears it, and features live products', async () => {
      await http()
        .post(`/api/v1/admin/products/${ids.pendingProduct}/moderate`)
        .set(bearer(tokens.admin))
        .send({ action: 'reject', reason: 'Photos are watermarked' })
        .expect(200);
      const seller = await http()
        .get(`/api/v1/seller/products/${ids.pendingProduct}`)
        .set(bearer(tokens.seller))
        .expect(200);
      expect(seller.body.data).toMatchObject({
        status: 'REJECTED',
        rejectionReason: 'Photos are watermarked',
      });

      const approved = await http()
        .post(`/api/v1/admin/products/${ids.pendingProduct}/moderate`)
        .set(bearer(tokens.admin))
        .send({ action: 'approve' })
        .expect(200);
      expect(approved.body.data).toMatchObject({ status: 'ACTIVE', rejectionReason: null });
      expect(approved.body.data.publishedAt).not.toBeNull();
      expect(ctx.jobs.notifications('ACCOUNT').map((n) => n.userId)).toContain(ids.seller);

      const featured = await http()
        .patch(`/api/v1/admin/products/${ids.pendingProduct}`)
        .set(bearer(tokens.admin))
        .send({ isFeatured: true })
        .expect(200);
      expect(featured.body.data.isFeatured).toBe(true);
    });

    it('leaves drafts alone', async () => {
      await http()
        .post(`/api/v1/admin/products/${ids.draftProduct}/moderate`)
        .set(bearer(tokens.admin))
        .send({ action: 'approve' })
        .expect(409);
      await http()
        .patch(`/api/v1/admin/products/${ids.draftProduct}`)
        .set(bearer(tokens.admin))
        .send({ isFeatured: true })
        .expect(409);
    });
  });

  describe('categories', () => {
    let created = '';

    it('creates a subcategory with a spec template and a generated slug', async () => {
      const res = await http()
        .post('/api/v1/admin/categories')
        .set(bearer(tokens.admin))
        .send({
          name: 'Brass Lamps',
          parentId: ids.top,
          isTrending: true,
          specTemplate: ['Height', 'Finish'],
          image: cmsUpload('brass-lamps'),
        })
        .expect(201);
      created = res.body.data.id;
      expect(res.body.data).toMatchObject({
        slug: 'brass-lamps',
        parentId: ids.top,
        specTemplate: ['Height', 'Finish'],
        isTrending: true,
      });
      const options = await http()
        .get('/api/v1/seller/categories')
        .set(bearer(tokens.seller))
        .expect(200);
      expect(options.body.data.map((c: { slug: string }) => c.slug)).toContain('brass-lamps');
    });

    it('keeps the tree two levels deep and slugs unique', async () => {
      const deep = await http()
        .post('/api/v1/admin/categories')
        .set(bearer(tokens.admin))
        .send({ name: 'Too Deep', parentId: ids.leaf })
        .expect(400);
      expect(deep.body.error.details[0].path).toBe('parentId');

      const dup = await http()
        .patch(`/api/v1/admin/categories/${created}`)
        .set(bearer(tokens.admin))
        .send({ slug: 'brass-items' })
        .expect(409);
      expect(dup.body.error.code).toBe('SLUG_TAKEN');
    });

    it('refuses images that were not uploaded as site content', async () => {
      const res = await http()
        .patch(`/api/v1/admin/categories/${created}`)
        .set(bearer(tokens.admin))
        .send({
          image: {
            url: 'https://res.cloudinary.com/e2e-cloud/image/upload/v1/digimart360/development/users/x/avatar/a.jpg',
            publicId: 'digimart360/development/users/x/avatar/a',
          },
        })
        .expect(403);
      expect(res.body.error.code).toBe('MEDIA_FORBIDDEN');
    });

    it('reorders siblings and blocks deleting categories in use', async () => {
      const res = await http()
        .post('/api/v1/admin/categories/reorder')
        .set(bearer(tokens.admin))
        .send({ parentId: ids.top, ids: [created, ids.leaf] })
        .expect(200);
      const order = res.body.data
        .filter((c: { parentId: string | null }) => c.parentId === ids.top)
        .map((c: { id: string }) => c.id);
      expect(order).toEqual([created, ids.leaf]);

      const inUse = await http()
        .delete(`/api/v1/admin/categories/${ids.leaf}`)
        .set(bearer(tokens.admin))
        .expect(409);
      expect(inUse.body.error.code).toBe('CATEGORY_IN_USE');
      await http()
        .delete(`/api/v1/admin/categories/${created}`)
        .set(bearer(tokens.admin))
        .expect(204);
    });
  });

  describe('homepage CMS, pages and FAQs', () => {
    it('publishes a banner to GET /home', async () => {
      const res = await http()
        .post('/api/v1/admin/banners')
        .set(bearer(tokens.admin))
        .send({
          title: 'Diwali sourcing season',
          image: cmsUpload('diwali'),
          ctaLabel: 'Browse brass',
          ctaHref: '/category/brass-items',
        })
        .expect(201);
      const home = await http().get('/api/v1/home').expect(200);
      expect(home.body.data.banners.map((b: { id: string }) => b.id)).toContain(res.body.data.id);

      const noLink = await http()
        .post('/api/v1/admin/banners')
        .set(bearer(tokens.admin))
        .send({ title: 'Broken', image: cmsUpload('x'), ctaLabel: 'Go' })
        .expect(400);
      expect(noLink.body.error.details[0].path).toBe('ctaHref');

      await http()
        .patch(`/api/v1/admin/banners/${res.body.data.id}`)
        .set(bearer(tokens.admin))
        .send({ isActive: false })
        .expect(200);
      const after = await http().get('/api/v1/home').expect(200);
      expect(after.body.data.banners).toHaveLength(0);
    });

    it('manages stats with unique keys, and reorders and deletes them', async () => {
      const a = await http()
        .post('/api/v1/admin/stats')
        .set(bearer(tokens.admin))
        .send({ key: 'products', label: 'Products', value: '10L+' })
        .expect(201);
      const b = await http()
        .post('/api/v1/admin/stats')
        .set(bearer(tokens.admin))
        .send({ key: 'suppliers', label: 'Suppliers', value: '50K+' })
        .expect(201);
      await http()
        .post('/api/v1/admin/stats')
        .set(bearer(tokens.admin))
        .send({ key: 'products', label: 'Again', value: '1' })
        .expect(409);
      await http()
        .post('/api/v1/admin/stats/reorder')
        .set(bearer(tokens.admin))
        .send({ ids: [b.body.data.id, a.body.data.id] })
        .expect(204);
      const home = await http().get('/api/v1/home').expect(200);
      expect(home.body.data.stats.map((s: { key: string }) => s.key)).toEqual([
        'suppliers',
        'products',
      ]);
      await http()
        .delete(`/api/v1/admin/stats/${a.body.data.id}`)
        .set(bearer(tokens.admin))
        .expect(204);
      await http()
        .delete(`/api/v1/admin/stats/${a.body.data.id}`)
        .set(bearer(tokens.admin))
        .expect(404);
    });

    it('edits and unpublishes a static page', async () => {
      await http()
        .patch('/api/v1/admin/pages/about')
        .set(bearer(tokens.admin))
        .send({ body: '# About us\n\nNew text written by the admin team.' })
        .expect(200);
      const page = await http().get('/api/v1/pages/about').expect(200);
      expect(page.body.data.body).toContain('New text');
      await http()
        .patch('/api/v1/admin/pages/about')
        .set(bearer(tokens.admin))
        .send({ isPublished: false })
        .expect(200);
      await http().get('/api/v1/pages/about').expect(404);
    });

    it('serves active FAQs publicly', async () => {
      const faq = await http()
        .post('/api/v1/admin/faqs')
        .set(bearer(tokens.admin))
        .send({
          audience: 'SELLER',
          question: 'How do I start selling?',
          answer: 'Press Start Selling.',
        })
        .expect(201);
      await http()
        .post('/api/v1/admin/faqs')
        .set(bearer(tokens.admin))
        .send({ question: 'Hidden question?', answer: 'Not shown yet.', isActive: false })
        .expect(201);
      const res = await http().get('/api/v1/faqs').expect(200);
      expect(res.body.data).toEqual([
        expect.objectContaining({ id: faq.body.data.id, audience: 'SELLER' }),
      ]);
    });
  });

  describe('buy leads and reviews', () => {
    it('approves a guest lead (emailing the guest), then marks it as spam', async () => {
      const res = await http()
        .post(`/api/v1/admin/requirements/${ids.guestLead}/moderate`)
        .set(bearer(tokens.admin))
        .send({ action: 'approve' })
        .expect(200);
      expect(res.body.data.status).toBe('OPEN');
      expect(ctx.jobs.notifications('SYSTEM')[0]?.email).toBe('guest@e2e.example');
      await http().get(`/api/v1/buy-leads/${ids.guestLead}`).expect(200);

      await http()
        .post(`/api/v1/admin/requirements/${ids.guestLead}/moderate`)
        .set(bearer(tokens.admin))
        .send({ action: 'spam', reason: 'Duplicate of an earlier lead' })
        .expect(200);
      await http().get(`/api/v1/buy-leads/${ids.guestLead}`).expect(404);
      await http()
        .post(`/api/v1/admin/requirements/${ids.guestLead}/moderate`)
        .set(bearer(tokens.admin))
        .send({ action: 'close' })
        .expect(409);
    });

    it('hides a review from the product page', async () => {
      await http()
        .patch(`/api/v1/admin/reviews/${ids.review}`)
        .set(bearer(tokens.admin))
        .send({ isHidden: true, reason: 'Spam link' })
        .expect(200);
      const list = await http()
        .get('/api/v1/admin/reviews?hidden=true')
        .set(bearer(tokens.admin))
        .expect(200);
      expect(list.body.data.map((r: { id: string }) => r.id)).toEqual([ids.review]);
    });
  });

  describe('users', () => {
    it('blocks a user at once, and unblocks them', async () => {
      await http().get('/api/v1/auth/me').set(bearer(tokens.buyer)).expect(200);
      const self = await http()
        .post(`/api/v1/admin/users/${ids.buyer}/block`)
        .set(bearer(tokens.buyer))
        .send({ reason: 'Trying to block' })
        .expect(403);
      expect(self.body.error.code).toBe('FORBIDDEN');

      const res = await http()
        .post(`/api/v1/admin/users/${ids.buyer}/block`)
        .set(bearer(tokens.admin))
        .send({ reason: 'Posting fake requirements' })
        .expect(200);
      expect(res.body.data).toMatchObject({
        isBlocked: true,
        blockedReason: 'Posting fake requirements',
      });

      // The still-unexpired access token stops working immediately.
      const blocked = await http().get('/api/v1/auth/me').set(bearer(tokens.buyer)).expect(403);
      expect(blocked.body.error.code).toBe('ACCOUNT_BLOCKED');
      const refresh = await ctx.prisma.refreshToken.count({
        where: { userId: ids.buyer, revokedAt: null },
      });
      expect(refresh).toBe(0);

      await http()
        .post(`/api/v1/admin/users/${ids.buyer}/unblock`)
        .set(bearer(tokens.admin))
        .expect(200);
      await http().get('/api/v1/auth/me').set(bearer(tokens.buyer)).expect(200);
    });

    it('protects admins from changing or blocking themselves', async () => {
      const me = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'admin@e2e.example' } });
      const role = await http()
        .patch(`/api/v1/admin/users/${me.id}`)
        .set(bearer(tokens.admin))
        .send({ role: 'BUYER' })
        .expect(403);
      expect(role.body.error.code).toBe('ADMIN_SELF_ACTION');
      await http()
        .post(`/api/v1/admin/users/${me.id}/block`)
        .set(bearer(tokens.admin))
        .send({ reason: 'Testing self block' })
        .expect(403);
    });

    it('ties roles to companies', async () => {
      const seller = await http()
        .patch(`/api/v1/admin/users/${ids.buyer}`)
        .set(bearer(tokens.admin))
        .send({ role: 'SELLER' })
        .expect(409);
      expect(seller.body.error.code).toBe('ROLE_CHANGE_NOT_ALLOWED');
      await http()
        .patch(`/api/v1/admin/users/${ids.seller}`)
        .set(bearer(tokens.admin))
        .send({ role: 'BUYER' })
        .expect(409);
    });

    it('removes admin access immediately when an admin is demoted', async () => {
      await http().get('/api/v1/admin/dashboard').set(bearer(tokens.admin2)).expect(200);
      await http()
        .patch(`/api/v1/admin/users/${ids.admin2}`)
        .set(bearer(tokens.admin))
        .send({ role: 'BUYER' })
        .expect(200);
      // The token still says ADMIN, but the live check refuses it.
      await http().get('/api/v1/admin/dashboard').set(bearer(tokens.admin2)).expect(403);
    });

    it('records every change in the audit log', async () => {
      const res = await http()
        .get(`/api/v1/admin/activity?entityType=user&entityId=${ids.buyer}`)
        .set(bearer(tokens.admin))
        .expect(200);
      expect(res.body.data.map((e: { action: string }) => e.action)).toEqual([
        'user.unblock',
        'user.block',
      ]);
      expect(res.body.data[1].reason).toBe('Posting fake requirements');
      expect(res.body.data[1].actor.email).toBe('admin@e2e.example');

      const company = await http()
        .get(`/api/v1/admin/activity?entityType=company&entityId=${ids.pendingCompany}`)
        .set(bearer(tokens.admin))
        .expect(200);
      expect(company.body.data.map((e: { action: string }) => e.action)).toEqual([
        'company.suspend',
        'company.approve',
        'company.reject',
      ]);
    });
  });
});
