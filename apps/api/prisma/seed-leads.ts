/**
 * Phase 1c seed: realistic enquiries, conversations, quotations (on enquiries and buy leads),
 * lead unlocks, a contact reveal, a guest enquiry, a pending guest requirement and in-app
 * notifications, so every dashboard and inbox has data on first run.
 */
import {
  EnquiryStatus,
  LeadSource,
  MessageKind,
  NotificationType,
  Prisma,
  type PrismaClient,
  QuotationStatus,
  RequirementStatus,
} from '@prisma/client';
import { computeQuotation } from '../src/quotations/quotation-math';

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3600 * 1000);
const daysFromNow = (days: number) => {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000);
  return new Date(`${d.toISOString().slice(0, 10)}T00:00:00.000Z`);
};
const inr = (n: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(n);

interface Conversation {
  buyerEmail: string;
  productSlugPrefix: string;
  quantity: string;
  unit: string;
  opening: string;
  reply?: string;
  status: EnquiryStatus;
  quote?: {
    quantity: number;
    unitPrice: number;
    gst: number;
    days: number;
    status: QuotationStatus;
    validInDays: number;
  };
  startedHoursAgo: number;
}

const CONVERSATIONS: Conversation[] = [
  {
    buyerEmail: 'priya.sharma@buyer.example',
    productSlugPrefix: 'green-cardamom-8-mm-bold',
    quantity: '50',
    unit: 'Kg',
    opening:
      'Need 50 kg of 8 mm bold cardamom for our restaurant chain in Mumbai. Please share best price and dispatch time.',
    reply:
      'Namaste Priya ji, fresh Idukki crop is available. We can dispatch in 5 days from Kochi. Sharing our quotation.',
    status: EnquiryStatus.WON,
    quote: {
      quantity: 50,
      unitPrice: 2380,
      gst: 5,
      days: 5,
      status: QuotationStatus.ACCEPTED,
      validInDays: 10,
    },
    startedHoursAgo: 96,
  },
  {
    buyerEmail: 'arjun.reddy@buyer.example',
    productSlugPrefix: 'fe-500d-tmt-bar-12-mm',
    quantity: '25',
    unit: 'Tonne',
    opening:
      'Residential project in Gachibowli needs 25 tonne Fe 500D, 12 mm. Delivery to site in Hyderabad.',
    reply:
      'Thank you. Ex-Raipur price with freight to Hyderabad is in the quotation. Mill test certificate included.',
    status: EnquiryStatus.QUOTED,
    quote: {
      quantity: 25,
      unitPrice: 56200,
      gst: 18,
      days: 6,
      status: QuotationStatus.SENT,
      validInDays: 7,
    },
    startedHoursAgo: 30,
  },
  {
    buyerEmail: 'neha.iyer@buyer.example',
    productSlugPrefix: '5-ply-corrugated-shipping-box',
    quantity: '5000',
    unit: 'Piece',
    opening:
      'Looking for 5-ply boxes 18x12x10 inch with 2-colour logo print for our D2C brand. Monthly 5,000 pcs.',
    reply: 'Can do. Sample in 3 days, bulk in 10 days. Quotation attached for the first lot.',
    status: EnquiryStatus.LOST,
    quote: {
      quantity: 5000,
      unitPrice: 44,
      gst: 18,
      days: 10,
      status: QuotationStatus.REJECTED,
      validInDays: 15,
    },
    startedHoursAgo: 240,
  },
  {
    buyerEmail: 'fatima.khan@buyer.example',
    productSlugPrefix: 'banarasi-art-silk-saree',
    quantity: '200',
    unit: 'Piece',
    opening:
      'Wedding season order for our boutique in Lucknow: 200 Banarasi art silk sarees, mixed colours.',
    reply: 'Happy to help. Which colours are you looking for? We have 18 shades in stock.',
    status: EnquiryStatus.CONTACTED,
    startedHoursAgo: 20,
  },
  {
    buyerEmail: 'rohit.verma@buyer.example',
    productSlugPrefix: '545-w-mono-perc-solar-panel',
    quantity: '40',
    unit: 'Piece',
    opening:
      'Need 40 panels for a 20 kW rooftop project in Indore. Are they ALMM listed? Need invoice with GST.',
    status: EnquiryStatus.NEW,
    startedHoursAgo: 3,
  },
  {
    buyerEmail: 'amandeep.kaur@buyer.example',
    productSlugPrefix: 'nitrile-examination-gloves',
    quantity: '1000',
    unit: 'Box',
    opening:
      'Hospital group in Chandigarh needs 1,000 boxes, sizes M and L. CE certificate required.',
    status: EnquiryStatus.NEW,
    startedHoursAgo: 1,
  },
];

export async function seedLeads(
  prisma: PrismaClient,
): Promise<{ enquiries: number; quotations: number; notifications: number; savedItems: number }> {
  const buyers = await prisma.user.findMany({
    where: { role: 'BUYER' },
    select: { id: true, name: true, email: true, phone: true },
  });
  const buyerByEmail = new Map(buyers.map((b) => [b.email, b]));
  let enquiryCount = 0;
  let quotationCount = 0;
  const notifications: Prisma.NotificationCreateManyInput[] = [];

  /* ── enquiries with conversations and quotations ── */
  for (const c of CONVERSATIONS) {
    const buyer = buyerByEmail.get(c.buyerEmail);
    const product = await prisma.product.findFirst({
      where: { slug: { startsWith: c.productSlugPrefix } },
      select: {
        id: true,
        name: true,
        company: { select: { id: true, name: true, ownerId: true, city: true } },
      },
    });
    if (!buyer || !product) continue;
    const t0 = hoursAgo(c.startedHoursAgo);
    const enquiry = await prisma.enquiry.create({
      data: {
        companyId: product.company.id,
        productId: product.id,
        buyerId: buyer.id,
        name: buyer.name ?? buyer.email,
        email: buyer.email,
        phone: buyer.phone,
        city: buyer.email.startsWith('priya') ? 'Mumbai' : null,
        quantity: c.quantity,
        unit: c.unit,
        message: c.opening,
        status: c.status,
        isRead: c.status !== EnquiryStatus.NEW,
        source: LeadSource.MARKETPLACE,
        createdAt: t0,
        lastMessageAt: t0,
      },
    });
    enquiryCount += 1;
    await prisma.message.create({
      data: {
        enquiryId: enquiry.id,
        senderId: buyer.id,
        body: c.opening,
        createdAt: t0,
        readAt: c.status === EnquiryStatus.NEW ? null : hoursAgo(c.startedHoursAgo - 1),
      },
    });
    notifications.push({
      userId: product.company.ownerId,
      type: NotificationType.ENQUIRY_NEW,
      title: `New enquiry for ${product.name}`,
      body: `${buyer.name}: ${c.opening.slice(0, 120)}`,
      link: `/seller/enquiries/${enquiry.id}`,
      createdAt: t0,
      readAt: c.status === EnquiryStatus.NEW ? null : hoursAgo(c.startedHoursAgo - 1),
    });

    let last = t0;
    if (c.reply) {
      last = hoursAgo(c.startedHoursAgo - 2);
      await prisma.message.create({
        data: {
          enquiryId: enquiry.id,
          senderId: product.company.ownerId,
          body: c.reply,
          createdAt: last,
          readAt: c.status === EnquiryStatus.CONTACTED ? null : hoursAgo(c.startedHoursAgo - 3),
        },
      });
      notifications.push({
        userId: buyer.id,
        type: NotificationType.MESSAGE_NEW,
        title: `New message from ${product.company.name}`,
        body: c.reply.slice(0, 160),
        link: `/messages/${enquiry.id}`,
        createdAt: last,
        readAt: c.status === EnquiryStatus.CONTACTED ? null : hoursAgo(c.startedHoursAgo - 3),
      });
    }

    if (c.quote) {
      const math = computeQuotation(
        [
          {
            productId: product.id,
            name: product.name,
            quantity: c.quote.quantity,
            unit: c.unit,
            unitPrice: c.quote.unitPrice,
          },
        ],
        c.quote.gst,
      );
      const quotedAt = hoursAgo(c.startedHoursAgo - 2.5);
      const quotation = await prisma.quotation.create({
        data: {
          companyId: product.company.id,
          buyerId: buyer.id,
          enquiryId: enquiry.id,
          items: math.lines as unknown as Prisma.InputJsonValue,
          subtotal: new Prisma.Decimal(math.subtotal),
          gstPercent: new Prisma.Decimal(c.quote.gst),
          total: new Prisma.Decimal(math.total),
          deliveryDays: c.quote.days,
          validTill: daysFromNow(c.quote.validInDays),
          terms:
            'Prices ex-works. 50% advance, balance against dispatch documents. GST invoice provided.',
          status: c.quote.status,
          createdAt: quotedAt,
        },
      });
      quotationCount += 1;
      await prisma.message.create({
        data: {
          enquiryId: enquiry.id,
          senderId: product.company.ownerId,
          kind: MessageKind.QUOTATION,
          body: `Quotation: ${inr(math.total)} incl. GST, delivery in ${c.quote.days} days.`,
          quotationId: quotation.id,
          createdAt: quotedAt,
          readAt: c.quote.status === QuotationStatus.SENT ? null : hoursAgo(c.startedHoursAgo - 4),
        },
      });
      last = quotedAt;
      notifications.push({
        userId: buyer.id,
        type: NotificationType.QUOTATION_NEW,
        title: `New quotation from ${product.company.name}`,
        body: `${product.company.name} quoted ${inr(math.total)} (incl. GST) for ${product.name}.`,
        link: `/buyer/quotations/${quotation.id}`,
        createdAt: quotedAt,
        readAt: c.quote.status === QuotationStatus.SENT ? null : hoursAgo(c.startedHoursAgo - 4),
      });
      if (c.quote.status !== QuotationStatus.SENT) {
        const decidedAt = hoursAgo(c.startedHoursAgo - 6);
        const accepted = c.quote.status === QuotationStatus.ACCEPTED;
        await prisma.message.create({
          data: {
            enquiryId: enquiry.id,
            kind: MessageKind.SYSTEM,
            body: accepted
              ? 'The buyer accepted this quotation.'
              : 'The buyer declined this quotation.',
            quotationId: quotation.id,
            createdAt: decidedAt,
          },
        });
        last = decidedAt;
        notifications.push({
          userId: product.company.ownerId,
          type: NotificationType.QUOTATION_UPDATED,
          title: accepted ? 'Your quotation was accepted' : 'Your quotation was declined',
          body: `${buyer.name} ${accepted ? 'accepted' : 'declined'} your quotation of ${inr(math.total)}.`,
          link: `/messages/${enquiry.id}`,
          createdAt: decidedAt,
        });
      }
    }
    await prisma.enquiry.update({ where: { id: enquiry.id }, data: { lastMessageAt: last } });
  }

  /* ── buy-lead quotations: two sellers quote the basmati and TMT leads (for comparison) ── */
  const leadQuotes: {
    titleStartsWith: string;
    sellers: { slug: string; unitPrice: number; days: number }[];
    qty: number;
    unit: string;
    gst: number;
  }[] = [
    {
      titleStartsWith: 'Need 2000 kg Basmati',
      qty: 2000,
      unit: 'Kg',
      gst: 5,
      sellers: [
        { slug: 'haryana-agro-foods', unitPrice: 94, days: 4 },
        { slug: 'kerala-spice-traders', unitPrice: 99, days: 6 },
      ],
    },
    {
      titleStartsWith: 'Fe 500D TMT Bars',
      qty: 25,
      unit: 'Tonne',
      gst: 18,
      sellers: [{ slug: 'bharat-tmt-and-steel', unitPrice: 55800, days: 5 }],
    },
  ];
  for (const lq of leadQuotes) {
    const requirement = await prisma.requirement.findFirst({
      where: { title: { startsWith: lq.titleStartsWith } },
    });
    if (!requirement) continue;
    for (const [i, s] of lq.sellers.entries()) {
      const company = await prisma.company.findUnique({
        where: { slug: s.slug },
        select: { id: true, name: true, ownerId: true },
      });
      if (!company) continue;
      const at = hoursAgo(8 - i * 2);
      await prisma.leadUnlock.create({
        data: {
          requirementId: requirement.id,
          companyId: company.id,
          createdAt: hoursAgo(9 - i * 2),
        },
      });
      const thread = await prisma.enquiry.create({
        data: {
          companyId: company.id,
          requirementId: requirement.id,
          buyerId: requirement.buyerId,
          name: requirement.contactName,
          email: requirement.contactEmail,
          phone: requirement.contactPhone,
          city: requirement.city,
          quantity: requirement.quantity,
          unit: requirement.unit,
          message: requirement.title,
          source: LeadSource.BUY_LEAD,
          status: EnquiryStatus.QUOTED,
          isRead: true,
          createdAt: at,
          lastMessageAt: at,
        },
      });
      enquiryCount += 1;
      const math = computeQuotation(
        [
          {
            name: requirement.title.replace(/^Need\s+/i, ''),
            quantity: lq.qty,
            unit: lq.unit,
            unitPrice: s.unitPrice,
          },
        ],
        lq.gst,
      );
      const quotation = await prisma.quotation.create({
        data: {
          companyId: company.id,
          buyerId: requirement.buyerId,
          requirementId: requirement.id,
          enquiryId: thread.id,
          items: math.lines as unknown as Prisma.InputJsonValue,
          subtotal: new Prisma.Decimal(math.subtotal),
          gstPercent: new Prisma.Decimal(lq.gst),
          total: new Prisma.Decimal(math.total),
          deliveryDays: s.days,
          validTill: daysFromNow(10),
          terms: 'Freight extra at actuals. Payment: 30% advance, 70% before dispatch.',
          createdAt: at,
        },
      });
      quotationCount += 1;
      await prisma.message.create({
        data: {
          enquiryId: thread.id,
          senderId: company.ownerId,
          kind: MessageKind.QUOTATION,
          body: `Quotation: ${inr(math.total)} incl. GST, delivery in ${s.days} days.`,
          quotationId: quotation.id,
          createdAt: at,
        },
      });
      if (requirement.buyerId) {
        notifications.push({
          userId: requirement.buyerId,
          type: NotificationType.QUOTATION_NEW,
          title: `New quotation from ${company.name}`,
          body: `${company.name} quoted ${inr(math.total)} (incl. GST) for your requirement.`,
          link: `/buyer/quotations/${quotation.id}`,
          createdAt: at,
        });
      }
    }
  }

  /* ── a contact reveal, a guest enquiry and a pending guest requirement ── */
  const priya = buyerByEmail.get('priya.sharma@buyer.example');
  const sunrise = await prisma.company.findUnique({
    where: { slug: 'sunrise-solar-energy' },
    select: { id: true, ownerId: true },
  });
  if (priya && sunrise) {
    const at = hoursAgo(5);
    const body = `${priya.name} viewed your contact details.`;
    const reveal = await prisma.enquiry.create({
      data: {
        companyId: sunrise.id,
        buyerId: priya.id,
        name: priya.name ?? priya.email,
        email: priya.email,
        phone: priya.phone,
        message: body,
        source: LeadSource.CONTACT_REVEAL,
        createdAt: at,
        lastMessageAt: at,
      },
    });
    await prisma.message.create({
      data: { enquiryId: reveal.id, kind: MessageKind.SYSTEM, body, createdAt: at },
    });
    enquiryCount += 1;
  }
  const morbi = await prisma.company.findUnique({
    where: { slug: 'morbi-ceramic-tiles' },
    select: { id: true },
  });
  if (morbi) {
    const at = hoursAgo(2);
    const opening =
      'Need 3,000 sq ft of 600x1200 GVT for a hotel lobby in Goa. Please share price with transport.';
    const guest = await prisma.enquiry.create({
      data: {
        companyId: morbi.id,
        name: 'Sanjay Naik',
        email: 'sanjay.naik@guest.example',
        city: 'Panaji',
        quantity: '3000',
        unit: 'Sq ft',
        message: opening,
        createdAt: at,
        lastMessageAt: at,
      },
    });
    await prisma.message.create({
      data: { enquiryId: guest.id, senderId: null, body: opening, createdAt: at },
    });
    enquiryCount += 1;
  }
  await prisma.requirement.create({
    data: {
      title: 'Need 500 kg dry red chillies (Guntur Teja)',
      description: 'Guest submission awaiting moderation (Phase 2 admin).',
      quantity: '500',
      unit: 'Kg',
      city: 'Pune',
      contactName: 'Sanjay Naik',
      contactEmail: 'sanjay.naik@guest.example',
      status: RequirementStatus.PENDING,
    },
  });

  /* ── a seller digest notification and a preference opt-out ── */
  const keralaOwner = await prisma.company.findUnique({
    where: { slug: 'kerala-spice-traders' },
    select: { ownerId: true },
  });
  if (keralaOwner) {
    notifications.push({
      userId: keralaOwner.ownerId,
      type: NotificationType.BUY_LEAD_MATCH,
      title: '2 new buy leads for Kerala Spice Traders',
      body: 'Buyers posted requirements in your categories in the last 24 hours.',
      link: '/seller/leads',
      createdAt: hoursAgo(12),
    });
  }
  const neha = buyerByEmail.get('neha.iyer@buyer.example');
  if (neha) {
    await prisma.notificationPreference.create({
      data: {
        userId: neha.id,
        type: NotificationType.MESSAGE_NEW,
        email: false,
        inApp: true,
        push: true,
      },
    });
  }
  await prisma.notification.createMany({ data: notifications });

  /* ── saved products and suppliers (buyer dashboard) ── */
  const popular = await prisma.product.findMany({
    where: { status: 'ACTIVE', company: { status: 'APPROVED' } },
    orderBy: [{ views: 'desc' }, { id: 'asc' }],
    take: 8,
    select: { id: true, companyId: true },
  });
  const saved: Prisma.SavedItemCreateManyInput[] = [];
  for (const [email, offset, count] of [
    ['priya.sharma@buyer.example', 0, 5],
    ['neha.iyer@buyer.example', 3, 3],
  ] as const) {
    const buyer = buyerByEmail.get(email);
    if (!buyer) continue;
    const picks = popular.slice(offset, offset + count);
    picks.forEach((product, index) =>
      saved.push({ userId: buyer.id, productId: product.id, createdAt: hoursAgo(index * 20 + 2) }),
    );
    for (const companyId of [...new Set(picks.map((p) => p.companyId))].slice(0, 2)) {
      saved.push({ userId: buyer.id, companyId, createdAt: hoursAgo(30) });
    }
  }
  await prisma.savedItem.createMany({ data: saved });

  /* ── a draft and a rejected listing, so the seller product table shows every status ── */
  const kerala = await prisma.company.findUnique({
    where: { slug: 'kerala-spice-traders' },
    select: { id: true, products: { take: 1, select: { categoryId: true } } },
  });
  const spiceCategory = kerala?.products[0]?.categoryId;
  if (kerala && spiceCategory) {
    await prisma.product.createMany({
      data: [
        {
          companyId: kerala.id,
          categoryId: spiceCategory,
          name: 'Organic White Pepper Whole',
          slug: 'organic-white-pepper-whole-kochi',
          description: 'Draft: awaiting the organic certificate before publishing.',
          priceUnit: 'Kg',
          status: 'DRAFT',
        },
        {
          companyId: kerala.id,
          categoryId: spiceCategory,
          name: 'Cardamom Mix Grade',
          slug: 'cardamom-mix-grade-kochi',
          priceMin: 1800,
          priceUnit: 'Kg',
          status: 'REJECTED',
          rejectionReason: 'Add at least one real photo of the product.',
        },
      ],
    });
  }

  return {
    enquiries: enquiryCount,
    quotations: quotationCount,
    notifications: notifications.length,
    savedItems: saved.length,
  };
}
