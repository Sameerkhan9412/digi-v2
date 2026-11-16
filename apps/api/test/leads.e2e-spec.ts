import request from 'supertest';
import { createTestApp, resetDatabase, type TestContext } from './utils';

/**
 * Phase 1c core loop against real PostgreSQL + Redis:
 * enquiry → seller reply → quotation → buyer accepts, and
 * buy lead → seller unlock → quotation → buyer compares.
 * Worker jobs are captured (CapturingJobsQueue) rather than processed.
 */
describe('Leads, quotations and messaging (e2e)', () => {
  let ctx: TestContext;
  const http = () => request(ctx.app.getHttpServer());
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const ids = {
    keralaProduct: '',
    keralaOwner: '',
    buyer: '',
    enquiry: '',
    quotation: '',
    requirement: '',
  };
  const tokens = { buyer: '', kerala: '', malabar: '' };
  const futureDate = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString().slice(0, 10);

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

    const food = await p.category.create({
      data: { name: 'Food & Agriculture', slug: 'food-and-agriculture' },
    });
    const spices = await p.category.create({
      data: { name: 'Spices', slug: 'spices', parentId: food.id },
    });

    const kerala = await p.company.create({
      data: {
        owner: {
          create: {
            email: 'owner@kerala.example',
            name: 'Thomas Varghese',
            role: 'SELLER',
            emailVerified: new Date(),
          },
        },
        name: 'Kerala Spice Traders',
        slug: 'kerala-spice-traders',
        businessType: 'TRADER',
        city: 'Kochi',
        state: 'Kerala',
        status: 'APPROVED',
        phone: '+919000020104',
        email: 'sales@kerala.example',
        contactPerson: 'Thomas Varghese',
        products: {
          create: {
            name: 'Green Cardamom 8 mm',
            slug: 'green-cardamom-8mm',
            categoryId: spices.id,
            status: 'ACTIVE',
            priceMin: 2350,
          },
        },
      },
      include: { products: true },
    });
    ids.keralaProduct = kerala.products[0]?.id ?? '';
    const malabar = await p.company.create({
      data: {
        owner: {
          create: {
            email: 'owner@malabar.example',
            name: 'Anil Kumar',
            role: 'SELLER',
            emailVerified: new Date(),
          },
        },
        name: 'Malabar Exports',
        slug: 'malabar-exports',
        businessType: 'EXPORTER',
        city: 'Kozhikode',
        state: 'Kerala',
        status: 'APPROVED',
        products: {
          create: {
            name: 'Black Pepper 550 GL',
            slug: 'black-pepper-550',
            categoryId: spices.id,
            status: 'ACTIVE',
          },
        },
      },
    });

    // Unlocking a buy lead costs one lead credit (ADR-0014).
    await p.creditTransaction.create({
      data: { companyId: malabar.id, amount: 1, remaining: 1, reason: 'ADMIN_GRANT' },
    });

    tokens.buyer = await signIn('priya@buyer.example');
    await p.user.update({
      where: { email: 'priya@buyer.example' },
      data: { name: 'Priya Sharma', phone: '+919000010100' },
    });
    tokens.kerala = await signIn('owner@kerala.example');
    tokens.malabar = await signIn('owner@malabar.example');
    ids.keralaOwner = (
      await p.user.findUniqueOrThrow({ where: { email: 'owner@kerala.example' } })
    ).id;
    ids.buyer = (await p.user.findUniqueOrThrow({ where: { email: 'priya@buyer.example' } })).id;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  describe('enquiry → reply → quotation → accept', () => {
    it('buyer sends an enquiry; a retry with the same Idempotency-Key does not duplicate it', async () => {
      ctx.jobs.clear();
      const body = {
        productId: ids.keralaProduct,
        quantity: '50',
        unit: 'Kg',
        message: 'Need 50 kg of 8 mm bold cardamom delivered to Mumbai.',
        name: 'Priya Sharma',
        email: 'priya@buyer.example',
        city: 'Mumbai',
      };
      const first = await http()
        .post('/api/v1/enquiries')
        .set(bearer(tokens.buyer))
        .set('idempotency-key', 'enquiry-0001-abcd')
        .send(body)
        .expect(201);
      const retry = await http()
        .post('/api/v1/enquiries')
        .set(bearer(tokens.buyer))
        .set('idempotency-key', 'enquiry-0001-abcd')
        .send(body)
        .expect(201);
      expect(retry.headers['idempotent-replayed']).toBe('true');
      expect(retry.body.data.id).toBe(first.body.data.id);
      expect(await ctx.prisma.enquiry.count()).toBe(1);
      ids.enquiry = first.body.data.id as string;
      expect(first.body.data).toMatchObject({
        threadId: ids.enquiry,
        company: { slug: 'kerala-spice-traders' },
        product: { slug: 'green-cardamom-8mm' },
      });

      const [notification] = ctx.jobs.notifications('ENQUIRY_NEW');
      expect(notification).toMatchObject({
        userId: ids.keralaOwner,
        link: `/seller/enquiries/${ids.enquiry}`,
      });
      expect(ctx.jobs.notifications()).toHaveLength(1);
    });

    it('the seller sees it unread in the inbox, with the buyer contact in the detail', async () => {
      const inbox = await http()
        .get('/api/v1/seller/enquiries?status=NEW')
        .set(bearer(tokens.kerala))
        .expect(200);
      expect(inbox.body.meta.total).toBe(1);
      expect(inbox.body.data[0]).toMatchObject({
        id: ids.enquiry,
        isRead: false,
        unreadCount: 1,
        subject: 'Green Cardamom 8 mm',
        buyerName: 'Priya Sharma',
      });

      const detail = await http()
        .get(`/api/v1/seller/enquiries/${ids.enquiry}`)
        .set(bearer(tokens.kerala))
        .expect(200);
      expect(detail.body.data).toMatchObject({
        isRead: true,
        buyerEmail: 'priya@buyer.example',
        quantity: '50',
        unit: 'Kg',
      });
    });

    it('other sellers and buyers cannot see the thread or the seller inbox', async () => {
      const foreign = await http()
        .get(`/api/v1/threads/${ids.enquiry}/messages`)
        .set(bearer(tokens.malabar))
        .expect(404);
      expect(foreign.body.error.code).toBe('THREAD_NOT_FOUND');
      await http()
        .get(`/api/v1/seller/enquiries/${ids.enquiry}`)
        .set(bearer(tokens.malabar))
        .expect(404);
      const buyerAsSeller = await http()
        .get('/api/v1/seller/enquiries')
        .set(bearer(tokens.buyer))
        .expect(403);
      expect(buyerAsSeller.body.error.code).toBe('FORBIDDEN');
    });

    it('the seller replies; the lead moves to CONTACTED and the buyer is notified', async () => {
      ctx.jobs.clear();
      await http()
        .post(`/api/v1/threads/${ids.enquiry}/messages`)
        .set(bearer(tokens.kerala))
        .send({ body: 'Thanks Priya. 8 mm bold is ₹2,350/kg. Packed in 25 kg bags.' })
        .expect(201);
      const enquiry = await ctx.prisma.enquiry.findUniqueOrThrow({ where: { id: ids.enquiry } });
      expect(enquiry.status).toBe('CONTACTED');
      expect(ctx.jobs.notifications('MESSAGE_NEW')).toEqual([
        expect.objectContaining({ userId: ids.buyer, link: `/messages/${ids.enquiry}` }),
      ]);
    });

    it('the buyer sees one unread message, and reading clears it', async () => {
      const threads = await http().get('/api/v1/threads').set(bearer(tokens.buyer)).expect(200);
      expect(threads.body.data[0]).toMatchObject({
        id: ids.enquiry,
        role: 'buyer',
        unreadCount: 1,
        counterpart: { name: 'Kerala Spice Traders' },
      });
      const unread = await http()
        .get('/api/v1/threads/unread-count')
        .set(bearer(tokens.buyer))
        .expect(200);
      expect(unread.body.data.unread).toBe(1);

      const one = await http()
        .get(`/api/v1/threads/${ids.enquiry}`)
        .set(bearer(tokens.buyer))
        .expect(200);
      expect(one.body.data).toMatchObject({ id: ids.enquiry, role: 'buyer', unreadCount: 1 });
      const hidden = await http()
        .get(`/api/v1/threads/${ids.enquiry}`)
        .set(bearer(tokens.malabar))
        .expect(404);
      expect(hidden.body.error.code).toBe('THREAD_NOT_FOUND');

      const messages = await http()
        .get(`/api/v1/threads/${ids.enquiry}/messages`)
        .set(bearer(tokens.buyer))
        .expect(200);
      expect(messages.body.data.map((m: { mine: boolean }) => m.mine)).toEqual([false, true]);
      const after = await http()
        .get('/api/v1/threads/unread-count')
        .set(bearer(tokens.buyer))
        .expect(200);
      expect(after.body.data.unread).toBe(0);
    });

    it('the seller sends a quotation; totals are computed by the server', async () => {
      ctx.jobs.clear();
      const res = await http()
        .post('/api/v1/quotations')
        .set(bearer(tokens.kerala))
        .send({
          enquiryId: ids.enquiry,
          items: [
            {
              productId: ids.keralaProduct,
              name: 'Green Cardamom 8 mm',
              quantity: 50,
              unit: 'Kg',
              unitPrice: 2350,
            },
          ],
          gstPercent: 5,
          deliveryDays: 7,
          validTill: futureDate,
          terms: '50% advance, balance before dispatch.',
        })
        .expect(201);
      ids.quotation = res.body.data.id as string;
      expect(res.body.data).toMatchObject({
        status: 'SENT',
        subtotal: 117500,
        gstAmount: 5875,
        total: 123375,
        isExpired: false,
        enquiryId: ids.enquiry,
      });

      const enquiry = await ctx.prisma.enquiry.findUniqueOrThrow({ where: { id: ids.enquiry } });
      expect(enquiry.status).toBe('QUOTED');
      const quoteMessage = await ctx.prisma.message.findFirstOrThrow({
        where: { enquiryId: ids.enquiry, kind: 'QUOTATION' },
      });
      expect(quoteMessage.quotationId).toBe(ids.quotation);
      expect(ctx.jobs.notifications('QUOTATION_NEW')).toEqual([
        expect.objectContaining({ userId: ids.buyer }),
      ]);
    });

    it('rejects past validity dates and quotes on someone else’s enquiry', async () => {
      const past = await http()
        .post('/api/v1/quotations')
        .set(bearer(tokens.kerala))
        .send({
          enquiryId: ids.enquiry,
          items: [{ name: 'Sample item', quantity: 1, unit: 'Kg', unitPrice: 1 }],
          validTill: '2020-01-01',
        })
        .expect(400);
      expect(past.body.error.details[0].path).toBe('validTill');
      const foreign = await http()
        .post('/api/v1/quotations')
        .set(bearer(tokens.malabar))
        .send({
          enquiryId: ids.enquiry,
          items: [{ name: 'Sample item', quantity: 1, unit: 'Kg', unitPrice: 1 }],
          validTill: futureDate,
        })
        .expect(404);
      expect(foreign.body.error.code).toBe('ENQUIRY_NOT_FOUND');
    });

    it('the buyer accepts the quotation once; the lead is WON and the seller notified', async () => {
      const list = await http()
        .get('/api/v1/buyer/quotations')
        .set(bearer(tokens.buyer))
        .expect(200);
      expect(list.body.data[0]).toMatchObject({
        id: ids.quotation,
        company: { name: 'Kerala Spice Traders' },
      });

      await http()
        .patch(`/api/v1/quotations/${ids.quotation}`)
        .set(bearer(tokens.kerala))
        .send({ status: 'ACCEPTED' })
        .expect(404);

      ctx.jobs.clear();
      const accepted = await http()
        .patch(`/api/v1/quotations/${ids.quotation}`)
        .set(bearer(tokens.buyer))
        .send({ status: 'ACCEPTED' })
        .expect(200);
      expect(accepted.body.data.status).toBe('ACCEPTED');
      expect(
        (await ctx.prisma.enquiry.findUniqueOrThrow({ where: { id: ids.enquiry } })).status,
      ).toBe('WON');
      expect(ctx.jobs.notifications('QUOTATION_UPDATED')).toEqual([
        expect.objectContaining({ userId: ids.keralaOwner }),
      ]);

      const again = await http()
        .patch(`/api/v1/quotations/${ids.quotation}`)
        .set(bearer(tokens.buyer))
        .send({ status: 'REJECTED' })
        .expect(409);
      expect(again.body.error.code).toBe('QUOTATION_ALREADY_DECIDED');
    });
  });

  describe('buy lead → unlock → quotation', () => {
    it('a signed-in buyer’s requirement goes live, contact hidden until unlocked', async () => {
      const res = await http()
        .post('/api/v1/requirements')
        .set(bearer(tokens.buyer))
        .send({
          title: 'Need 200 kg black pepper 550 GL',
          category: 'spices',
          quantity: '200',
          unit: 'Kg',
          budget: 140000,
          city: 'Mumbai',
          contactName: 'Priya Sharma',
          contactEmail: 'someone-else@example.com',
        })
        .expect(201);
      ids.requirement = res.body.data.id as string;
      expect(res.body.data).toMatchObject({
        status: 'OPEN',
        quotationCount: 0,
        category: { slug: 'spices' },
      });
      // Signed-in buyers always use their verified email as the contact.
      expect(
        (await ctx.prisma.requirement.findUniqueOrThrow({ where: { id: ids.requirement } }))
          .contactEmail,
      ).toBe('priya@buyer.example');

      const lead = await http().get(`/api/v1/buy-leads/${ids.requirement}`).expect(200);
      expect(lead.body.data).toMatchObject({ unlocked: false, contact: null });
    });

    it('a matching seller sees it, unlocks it and gets the contact', async () => {
      const leads = await http()
        .get('/api/v1/seller/leads')
        .set(bearer(tokens.malabar))
        .expect(200);
      expect(leads.body.data).toEqual([
        expect.objectContaining({ id: ids.requirement, unlocked: false, quoted: false }),
      ]);

      const unlocked = await http()
        .post(`/api/v1/buy-leads/${ids.requirement}/unlock`)
        .set(bearer(tokens.malabar))
        .expect(200);
      expect(unlocked.body.data).toMatchObject({
        unlocked: true,
        contact: { name: 'Priya Sharma', email: 'priya@buyer.example' },
      });
      await http()
        .post(`/api/v1/buy-leads/${ids.requirement}/unlock`)
        .set(bearer(tokens.malabar))
        .expect(200);
      expect(await ctx.prisma.leadUnlock.count()).toBe(1);
      // One credit spent; the second unlock of the same lead was free.
      const lot = await ctx.prisma.creditTransaction.findFirstOrThrow({ where: { amount: 1 } });
      expect(lot.remaining).toBe(0);
    });

    it('quoting on the lead opens a conversation the buyer can see', async () => {
      const res = await http()
        .post('/api/v1/quotations')
        .set(bearer(tokens.malabar))
        .send({
          requirementId: ids.requirement,
          items: [{ name: 'Black Pepper 550 GL', quantity: 200, unit: 'Kg', unitPrice: 660 }],
          validTill: futureDate,
        })
        .expect(201);
      expect(res.body.data).toMatchObject({
        requirementId: ids.requirement,
        subtotal: 132000,
        total: 155760,
      });

      const requirements = await http()
        .get('/api/v1/buyer/requirements')
        .set(bearer(tokens.buyer))
        .expect(200);
      expect(
        requirements.body.data.find((r: { id: string }) => r.id === ids.requirement),
      ).toMatchObject({ quotationCount: 1 });
      const compare = await http()
        .get(`/api/v1/buyer/quotations?requirementId=${ids.requirement}`)
        .set(bearer(tokens.buyer))
        .expect(200);
      expect(compare.body.meta.total).toBe(1);
      const threads = await http().get('/api/v1/threads').set(bearer(tokens.buyer)).expect(200);
      expect(
        threads.body.data.map((t: { counterpart: { name: string } }) => t.counterpart.name),
      ).toContain('Malabar Exports');

      const sellerLeads = await http()
        .get('/api/v1/seller/leads')
        .set(bearer(tokens.malabar))
        .expect(200);
      expect(sellerLeads.body.data[0]).toMatchObject({ unlocked: true, quoted: true });
    });

    it('a seller cannot quote their own requirement; a closed requirement takes no quotes', async () => {
      const own = await http()
        .post('/api/v1/requirements')
        .set(bearer(tokens.kerala))
        .send({
          title: 'Need jute bags for packing',
          category: 'spices',
          contactName: 'Thomas Varghese',
          contactEmail: 'owner@kerala.example',
        })
        .expect(201);
      const self = await http()
        .post('/api/v1/quotations')
        .set(bearer(tokens.kerala))
        .send({
          requirementId: own.body.data.id,
          items: [{ name: 'Sample item', quantity: 1, unit: 'Pc', unitPrice: 1 }],
          validTill: futureDate,
        })
        .expect(403);
      expect(self.body.error.code).toBe('CANNOT_QUOTE_OWN_REQUIREMENT');

      await http()
        .patch(`/api/v1/buyer/requirements/${ids.requirement}`)
        .set(bearer(tokens.buyer))
        .send({ status: 'CLOSED' })
        .expect(200);
      const closed = await http()
        .post('/api/v1/quotations')
        .set(bearer(tokens.kerala))
        .send({
          requirementId: ids.requirement,
          items: [{ name: 'Sample item', quantity: 1, unit: 'Pc', unitPrice: 1 }],
          validTill: futureDate,
        })
        .expect(409);
      expect(closed.body.error.code).toBe('REQUIREMENT_CLOSED');
    });
  });

  describe('guests, spam and contact reveal', () => {
    it('rejects bots that fill the honeypot', async () => {
      const res = await http()
        .post('/api/v1/enquiries')
        .send({
          companySlug: 'kerala-spice-traders',
          message: 'Cheap watches available now!!',
          name: 'Bot',
          email: 'bot@spam.example',
          website: 'http://spam.example',
        })
        .expect(400);
      expect(res.body.error.details[0].path).toBe('website');
    });

    it('a guest’s enquiry and requirement become theirs after they sign in', async () => {
      await http()
        .post('/api/v1/enquiries')
        .send({
          companySlug: 'malabar-exports',
          message: 'Please share your export price list.',
          name: 'Arjun Reddy',
          email: 'arjun@buyer.example',
        })
        .expect(201);
      const guestLead = await http()
        .post('/api/v1/requirements')
        .send({
          title: 'Need 1 tonne turmeric',
          contactName: 'Arjun Reddy',
          contactEmail: 'arjun@buyer.example',
        })
        .expect(201);
      expect(guestLead.body.data.status).toBe('PENDING');
      await http().get(`/api/v1/buy-leads/${guestLead.body.data.id}`).expect(404);

      const token = await signIn('arjun@buyer.example');
      const enquiries = await http().get('/api/v1/buyer/enquiries').set(bearer(token)).expect(200);
      expect(enquiries.body.data).toEqual([
        expect.objectContaining({
          company: expect.objectContaining({ slug: 'malabar-exports' }),
          unreadCount: 0,
        }),
      ]);
      const requirements = await http()
        .get('/api/v1/buyer/requirements')
        .set(bearer(token))
        .expect(200);
      expect(requirements.body.meta.total).toBe(1);
    });

    it('sellers cannot enquire to their own company', async () => {
      const res = await http()
        .post('/api/v1/enquiries')
        .set(bearer(tokens.kerala))
        .send({
          productId: ids.keralaProduct,
          message: 'Testing my own listing here.',
          name: 'Thomas Varghese',
          email: 'owner@kerala.example',
        })
        .expect(403);
      expect(res.body.error.code).toBe('CANNOT_ENQUIRE_OWN_COMPANY');
    });

    it('revealing a supplier’s contact needs sign-in and is logged once per day as a lead', async () => {
      await http().post('/api/v1/companies/kerala-spice-traders/contact').send({}).expect(401);
      ctx.jobs.clear();
      const res = await http()
        .post('/api/v1/companies/kerala-spice-traders/contact')
        .set(bearer(tokens.buyer))
        .send({ productId: ids.keralaProduct })
        .expect(200);
      expect(res.body.data).toMatchObject({
        phone: '+919000020104',
        email: 'sales@kerala.example',
        person: 'Thomas Varghese',
      });
      await http()
        .post('/api/v1/companies/kerala-spice-traders/contact')
        .set(bearer(tokens.buyer))
        .send({})
        .expect(200);
      expect(await ctx.prisma.enquiry.count({ where: { source: 'CONTACT_REVEAL' } })).toBe(1);
      expect(ctx.jobs.notifications('ENQUIRY_NEW')).toHaveLength(1);
    });
  });

  describe('notifications', () => {
    it('lists, counts and marks in-app notifications (rows are written by the worker)', async () => {
      await ctx.prisma.notification.createMany({
        data: [
          {
            userId: ids.buyer,
            type: 'QUOTATION_NEW',
            title: 'New quotation',
            link: '/buyer/quotations/x',
          },
          { userId: ids.buyer, type: 'MESSAGE_NEW', title: 'New message' },
          { userId: ids.keralaOwner, type: 'ENQUIRY_NEW', title: 'Not yours' },
        ],
      });
      const list = await http().get('/api/v1/notifications').set(bearer(tokens.buyer)).expect(200);
      expect(list.body.meta.total).toBe(2);
      expect(
        (await http().get('/api/v1/notifications/unread-count').set(bearer(tokens.buyer))).body.data
          .unread,
      ).toBe(2);

      const foreign = await ctx.prisma.notification.findFirstOrThrow({
        where: { userId: ids.keralaOwner },
      });
      await http()
        .post(`/api/v1/notifications/${foreign.id}/read`)
        .set(bearer(tokens.buyer))
        .expect(404);
      await http()
        .post(`/api/v1/notifications/${list.body.data[0].id}/read`)
        .set(bearer(tokens.buyer))
        .expect(204);
      expect(
        (await http().get('/api/v1/notifications/unread-count').set(bearer(tokens.buyer))).body.data
          .unread,
      ).toBe(1);
      await http().post('/api/v1/notifications/read-all').set(bearer(tokens.buyer)).expect(204);
      expect(
        (await http().get('/api/v1/notifications?unread=true').set(bearer(tokens.buyer))).body.meta
          .total,
      ).toBe(0);
    });

    it('stores per-type channel preferences with defaults on', async () => {
      const before = await http()
        .get('/api/v1/notifications/preferences')
        .set(bearer(tokens.buyer))
        .expect(200);
      expect(before.body.data).toHaveLength(5);
      expect(before.body.data.every((p: { email: boolean }) => p.email)).toBe(true);
      const res = await http()
        .put('/api/v1/notifications/preferences')
        .set(bearer(tokens.buyer))
        .send({ preferences: [{ type: 'MESSAGE_NEW', email: false, inApp: true, push: false }] })
        .expect(200);
      expect(res.body.data.find((p: { type: string }) => p.type === 'MESSAGE_NEW')).toEqual({
        type: 'MESSAGE_NEW',
        email: false,
        inApp: true,
        push: false,
      });
    });
  });

  describe('media', () => {
    it('signs uploads into the caller’s folder and only deletes their own assets', async () => {
      const company = await ctx.prisma.company.findUniqueOrThrow({
        where: { slug: 'kerala-spice-traders' },
      });
      const signed = await http()
        .post('/api/v1/media/sign')
        .set(bearer(tokens.kerala))
        .send({ purpose: 'product' })
        .expect(200);
      expect(signed.body.data).toMatchObject({
        cloudName: 'e2e-cloud',
        apiKey: 'e2e-key',
        folder: `digimart360/development/companies/${company.id}/products`,
      });
      expect(signed.body.data.signature).toMatch(/^[0-9a-f]{40}$/);

      const noCompany = await http()
        .post('/api/v1/media/sign')
        .set(bearer(tokens.buyer))
        .send({ purpose: 'product' })
        .expect(403);
      expect(noCompany.body.error.code).toBe('COMPANY_REQUIRED');
      await http().post('/api/v1/media/sign').send({ purpose: 'avatar' }).expect(401);

      ctx.jobs.clear();
      const own = `${signed.body.data.folder as string}/cardamom-1`;
      await http()
        .delete(`/api/v1/media/${encodeURIComponent(own)}`)
        .set(bearer(tokens.kerala))
        .expect(204);
      expect(ctx.jobs.jobs).toEqual([
        { queue: 'media', name: 'media.delete', data: { publicId: own, resourceType: 'image' } },
      ]);
      const foreign = await http()
        .delete(`/api/v1/media/${encodeURIComponent(own)}`)
        .set(bearer(tokens.malabar))
        .expect(403);
      expect(foreign.body.error.code).toBe('MEDIA_FORBIDDEN');
    });

    it('accepts only the sender’s own uploads as message attachments', async () => {
      const res = await http()
        .post(`/api/v1/threads/${ids.enquiry}/messages`)
        .set(bearer(tokens.buyer))
        .send({
          body: 'Spec sheet attached',
          attachments: [
            {
              url: 'https://res.cloudinary.com/e2e-cloud/image/upload/v1/x.pdf',
              publicId: 'digimart360/development/users/someone-else/attachments/x',
              name: 'spec.pdf',
            },
          ],
        })
        .expect(403);
      expect(res.body.error.code).toBe('MEDIA_FORBIDDEN');
    });
  });
});
