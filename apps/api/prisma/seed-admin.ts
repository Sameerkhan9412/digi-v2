/**
 * Phase 2 seed: help-centre FAQs, plus work in every admin moderation queue so the panel is
 * useful on a fresh database (a seller awaiting approval, a product awaiting review) and a
 * few audit-log entries for the dashboard feed.
 */
import {
  BusinessType,
  CompanyStatus,
  FaqAudience,
  type PrismaClient,
  ProductStatus,
  Role,
} from '@prisma/client';
import { cld, imagePool } from './seed-data';

const faqs: { audience: FaqAudience; question: string; answer: string }[] = [
  {
    audience: FaqAudience.BUYER,
    question: 'How do I get the best price for a product?',
    answer:
      'Open the product and press **Get Best Price**. Tell the supplier the quantity you need and where to deliver; replies arrive in **Messages** and by email.',
  },
  {
    audience: FaqAudience.BUYER,
    question: 'What happens after I post a requirement?',
    answer:
      'Suppliers who sell in that category see it as a buy lead and send you quotations. Compare up to three side by side in **My Dashboard → Quotes received**.',
  },
  {
    audience: FaqAudience.BUYER,
    question: 'Is Digimart 360 free for buyers?',
    answer: 'Yes. Searching, enquiring, posting requirements and receiving quotations are free.',
  },
  {
    audience: FaqAudience.BUYER,
    question: 'How do I know a supplier is genuine?',
    answer:
      'Look for the **Verified** and **GST** badges: our team has checked the business documents and the GSTIN. Read reviews and check how long the supplier has been a member.',
  },
  {
    audience: FaqAudience.SELLER,
    question: 'How do I start selling?',
    answer:
      'Press **Start Selling**, fill in your business details, contact address and story, then add products. Your profile goes live after a quick review by our team.',
  },
  {
    audience: FaqAudience.SELLER,
    question: 'Why is my product "In review"?',
    answer:
      'Products that were sent back for changes are checked again after you resubmit them. Most reviews finish within one working day.',
  },
  {
    audience: FaqAudience.SELLER,
    question: 'How do I get the Verified badge?',
    answer:
      'Complete your profile with your GSTIN, PAN and address. Our team verifies the details and adds the badge; you will get an email when it is done.',
  },
  {
    audience: FaqAudience.SELLER,
    question: 'How do buy leads work?',
    answer:
      'Buy leads are requirements posted by buyers in your categories. Open one, unlock the contact details and send a quotation from **Seller Dashboard → Buy leads**.',
  },
  {
    audience: FaqAudience.GENERAL,
    question: 'How do I sign in?',
    answer:
      'Enter your email address and we send you a 6-digit code. There is no password to remember. You can also continue with Google.',
  },
  {
    audience: FaqAudience.GENERAL,
    question: 'How do I report a problem or a suspicious listing?',
    answer:
      'Email support@digimart360.example with the page link. For complaints under the IT Rules, contact our Grievance Officer (see the Grievance page).',
  },
];

export async function seedAdmin(prisma: PrismaClient): Promise<{ faqs: number }> {
  await prisma.faqItem.createMany({
    data: faqs.map((faq, index) => ({ ...faq, sortOrder: (index + 1) * 10 })),
  });

  const admin = await prisma.user.findUniqueOrThrow({
    where: { email: 'admin@digimart360.example' },
    select: { id: true },
  });
  const furniture = await prisma.category.findUniqueOrThrow({
    where: { slug: 'wooden-furniture' },
    select: { id: true },
  });
  const spices = await prisma.category.findUniqueOrThrow({
    where: { slug: 'spices' },
    select: { id: true },
  });
  const pool = imagePool['handicrafts-and-home-decor'] ?? ['sample'];

  // A seller who signed up and is waiting for approval (hidden from the marketplace).
  const owner = await prisma.user.create({
    data: {
      name: 'Mahendra Singh Rathore',
      email: 'owner@jodhpur-wood-arts.example',
      emailVerified: new Date(),
      phone: '+919000020001',
      role: Role.SELLER,
    },
  });
  const pending = await prisma.company.create({
    data: {
      ownerId: owner.id,
      name: 'Jodhpur Wood Arts',
      slug: 'jodhpur-wood-arts',
      businessType: BusinessType.MANUFACTURER,
      yearEstablished: 2012,
      employeeCount: '26-50',
      gstNumber: '08ABCPR4321K1Z5',
      panNumber: 'ABCPR4321K',
      contactPerson: 'Mahendra Singh Rathore',
      email: 'sales@jodhpur-wood-arts.example',
      phone: '+919000020001',
      address: 'Plot 14, Basni Industrial Area Phase II',
      city: 'Jodhpur',
      state: 'Rajasthan',
      pincode: '342005',
      isExporter: true,
      exportCountries: ['United States', 'Germany'],
      about:
        'Solid sheesham and mango wood furniture, hand-finished in Jodhpur. Coffee tables, sideboards and dining sets for retailers and hotels.',
      status: CompanyStatus.PENDING,
      createdAt: new Date(Date.now() - 26 * 3600 * 1000),
    },
  });
  for (const [index, product] of [
    { name: 'Sheesham Wood Coffee Table', slug: 'sheesham-wood-coffee-table-jodhpur', price: 7800 },
    {
      name: 'Mango Wood Sideboard 3 Door',
      slug: 'mango-wood-sideboard-3-door-jodhpur',
      price: 18500,
    },
  ].entries()) {
    await prisma.product.create({
      data: {
        companyId: pending.id,
        categoryId: furniture.id,
        name: product.name,
        slug: product.slug,
        description: 'Hand-finished solid wood with a natural lacquer. Custom sizes on request.',
        priceMin: product.price,
        priceMax: Math.round(product.price * 1.3),
        priceUnit: 'Piece',
        moq: 10,
        moqUnit: 'Piece',
        status: ProductStatus.ACTIVE,
        publishedAt: new Date(),
        images: { create: [{ ...cld(pool[index % pool.length] ?? 'sample'), sortOrder: 0 }] },
        specs: {
          create: [
            {
              label: 'Material',
              value: index === 0 ? 'Sheesham wood' : 'Mango wood',
              sortOrder: 0,
            },
            { label: 'Finish', value: 'Natural lacquer', sortOrder: 1 },
          ],
        },
      },
    });
  }

  // A product resubmitted after a rejection, waiting in the review queue.
  const kerala = await prisma.company.findUniqueOrThrow({
    where: { slug: 'kerala-spice-traders' },
    select: { id: true },
  });
  await prisma.product.create({
    data: {
      companyId: kerala.id,
      categoryId: spices.id,
      name: 'Kerala Cloves Hand Picked',
      slug: 'kerala-cloves-hand-picked-kochi',
      description: 'Sun-dried, hand-picked cloves from Idukki. Moisture below 12%.',
      priceMin: 950,
      priceMax: 1100,
      priceUnit: 'Kg',
      moq: 50,
      moqUnit: 'Kg',
      status: ProductStatus.PENDING,
      rejectionReason: 'Price per unit was missing.',
      images: { create: [{ ...cld('samples/food/spices'), sortOrder: 0 }] },
    },
  });

  // Activity feed history.
  const approved = await prisma.company.findMany({
    where: { status: CompanyStatus.APPROVED },
    orderBy: { createdAt: 'asc' },
    take: 3,
    select: { id: true, name: true },
  });
  await prisma.adminAuditLog.createMany({
    data: approved.map((company, index) => ({
      actorId: admin.id,
      action: 'company.approve',
      entityType: 'company',
      entityId: company.id,
      summary: `Approved ${company.name}`,
      metadata: { from: 'PENDING', to: 'APPROVED' },
      createdAt: new Date(Date.now() - (index + 3) * 24 * 3600 * 1000),
    })),
  });

  return { faqs: faqs.length };
}
