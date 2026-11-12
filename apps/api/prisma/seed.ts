/**
 * Seeds a development / staging database with realistic Indian data.
 *
 *   pnpm db:seed            # wipes and re-seeds (refuses on APP_ENV=production)
 *
 * Accounts (sign in with email OTP; codes land in Mailpit at http://localhost:8025):
 *   admin@digimart360.example                  ADMIN
 *   owner@<company-slug>.example               SELLER (one per company)
 *   priya.sharma@buyer.example, …              BUYER
 *   owner@jodhpur-wood-arts.example            SELLER awaiting admin approval
 *
 * Production has no seed: create the first admin with `pnpm admin:create --email …`.
 */
import {
  CompanyStatus,
  Prisma,
  PrismaClient,
  ProductStatus,
  RequirementStatus,
  Role,
} from '@prisma/client';
import {
  banners,
  brands,
  buyers,
  categories,
  cld,
  cmsPages,
  companies,
  imagePool,
  requirements,
  reviewComments,
  siteStats,
  testimonials,
} from './seed-data';
import { seedAdmin } from './seed-admin';
import { seedAnalytics } from './seed-analytics';
import { seedBilling } from './seed-billing';
import { seedSites } from './seed-sites';
import { seedLeads } from './seed-leads';

const prisma = new PrismaClient();

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 3600 * 1000);

async function wipe(): Promise<void> {
  // Children before parents. TRUNCATE … CASCADE keeps this short and fast.
  const tables = [
    'LeadMatch',
    'ProductDailyStat',
    'CompanyDailyStat',
    'CreditTransaction',
    'Invoice',
    'InvoiceSequence',
    'Refund',
    'PaymentEvent',
    'Subscription',
    'Payment',
    'CreditPack',
    'Plan',
    'AdminAuditLog',
    'FaqItem',
    'NotificationPreference',
    'Notification',
    'SavedItem',
    'Quotation',
    'LeadUnlock',
    'Requirement',
    'Message',
    'Enquiry',
    'Review',
    'ProductSpec',
    'ProductImage',
    'Product',
    'Company',
    'Category',
    'DeviceToken',
    'RefreshToken',
    'OAuthAccount',
    'EmailOtp',
    'User',
    'Banner',
    'Brand',
    'Testimonial',
    'SiteStat',
    'CmsPage',
  ];
  await prisma.$executeRawUnsafe(
    `TRUNCATE ${tables.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
}

async function main(): Promise<void> {
  if (process.env.APP_ENV === 'production' && !process.argv.includes('--force')) {
    throw new Error('Refusing to seed a production database (pass --force if you really mean it).');
  }

  console.warn('Seeding Digimart 360…');
  await wipe();

  // Categories
  const categoryIdBySlug = new Map<string, string>();
  const topSlugBySubSlug = new Map<string, string>();
  for (const [index, top] of categories.entries()) {
    const parent = await prisma.category.create({
      data: {
        name: top.name,
        slug: top.slug,
        icon: top.icon,
        image: cld(top.image).url,
        description: top.description,
        seoIntro: `${top.description} Compare prices, connect with verified suppliers and get quotes on Digimart 360.`,
        isTrending: top.isTrending ?? false,
        sortOrder: index,
        specTemplate: [],
      },
    });
    categoryIdBySlug.set(top.slug, parent.id);
    for (const [childIndex, child] of top.children.entries()) {
      const pool = imagePool[top.slug] ?? ['sample'];
      const created = await prisma.category.create({
        data: {
          name: child.name,
          slug: child.slug,
          parentId: parent.id,
          image: cld(pool[childIndex % pool.length] ?? 'sample').url,
          isTrending: child.isTrending ?? false,
          sortOrder: childIndex,
          specTemplate: child.specTemplate,
        },
      });
      categoryIdBySlug.set(child.slug, created.id);
      topSlugBySubSlug.set(child.slug, top.slug);
    }
  }

  // Admin
  await prisma.user.create({
    data: {
      name: 'Digimart Admin',
      email: 'admin@digimart360.example',
      emailVerified: new Date(),
      phone: '+919000000001',
      role: Role.ADMIN,
    },
  });

  // Buyers
  const buyerIds: string[] = [];
  for (const [index, buyer] of buyers.entries()) {
    const user = await prisma.user.create({
      data: {
        name: buyer.name,
        email: buyer.email,
        emailVerified: new Date(),
        phone: `+9190000${String(10100 + index).padStart(5, '0')}`,
        role: Role.BUYER,
      },
    });
    buyerIds.push(user.id);
  }

  // Sellers, companies, products
  let productCount = 0;
  const productIds: string[] = [];
  for (const [companyIndex, company] of companies.entries()) {
    const ownerEmail = `owner@${company.slug}.example`;
    const phone = `+9190000${String(20100 + companyIndex).padStart(5, '0')}`;
    const owner = await prisma.user.create({
      data: {
        name: company.owner,
        email: ownerEmail,
        emailVerified: new Date(),
        phone,
        role: Role.SELLER,
      },
    });

    const createdCompany = await prisma.company.create({
      data: {
        ownerId: owner.id,
        name: company.name,
        slug: company.slug,
        logo: null,
        banner: cld(
          imagePool[topSlugBySubSlug.get(company.products[0]?.category ?? '') ?? '']?.[0] ??
            'sample',
        ).url,
        about: company.about,
        businessType: company.businessType,
        yearEstablished: company.yearEstablished,
        employeeCount: company.employeeCount,
        annualTurnover: company.annualTurnover,
        gstNumber: company.gstNumber,
        panNumber: company.panNumber,
        iecCode: company.iecCode ?? null,
        contactPerson: company.owner,
        email: `sales@${company.slug}.example`,
        phone,
        address: company.address,
        city: company.city,
        state: company.state,
        pincode: company.pincode,
        isExporter: company.isExporter,
        exportCountries: company.exportCountries,
        status: CompanyStatus.APPROVED,
        isVerified: company.isVerified,
        gstVerified: company.gstVerified,
        isPremium: company.isPremium,
        verifiedAt: company.isVerified ? daysAgo(100 + companyIndex * 7) : null,
        responseRate: company.responseRate,
        subdomain: company.slug.split('-').slice(0, 2).join(''),
        createdAt: daysAgo(400 - companyIndex * 20),
      },
    });

    for (const [productIndex, product] of company.products.entries()) {
      const categoryId = categoryIdBySlug.get(product.category);
      if (!categoryId)
        throw new Error(`Unknown category "${product.category}" for ${product.name}`);
      const pool = imagePool[topSlugBySubSlug.get(product.category) ?? ''] ?? ['sample'];
      const images = [0, 1].map((offset) =>
        cld(pool[(productIndex + offset + companyIndex) % pool.length] ?? 'sample'),
      );
      const slug = `${product.name}-${company.city}`
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      const created = await prisma.product.create({
        data: {
          companyId: createdCompany.id,
          categoryId,
          name: product.name,
          slug,
          description: `${product.description}\n\nSupplied by ${company.name}, ${company.city}. GST invoice, pan-India delivery${company.isExporter ? ' and export documentation' : ''} available.`,
          priceMin: product.priceMin != null ? new Prisma.Decimal(product.priceMin) : null,
          priceMax: product.priceMax != null ? new Prisma.Decimal(product.priceMax) : null,
          priceUnit: product.priceUnit ?? null,
          moq: product.moq ?? null,
          moqUnit: product.moqUnit ?? null,
          brand: product.brand ?? null,
          isService: product.isService ?? false,
          isFeatured: product.isFeatured ?? false,
          status: ProductStatus.ACTIVE,
          views: 40 + ((companyIndex * 37 + productIndex * 53) % 900),
          publishedAt: daysAgo(90 - productIndex * 3),
          createdAt: daysAgo(90 - productIndex * 3),
          images: {
            create: images.map((image, sortOrder) => ({
              url: image.url,
              publicId: image.publicId,
              alt: product.name,
              sortOrder,
            })),
          },
          specs: {
            create: product.specs.map(([label, value], sortOrder) => ({ label, value, sortOrder })),
          },
        },
      });
      productIds.push(created.id);
      productCount += 1;
    }
  }

  // Reviews: each buyer reviews a spread of products (one review per user per product).
  let reviewCount = 0;
  for (const [buyerIndex, buyerId] of buyerIds.entries()) {
    for (let k = 0; k < 6; k += 1) {
      const productId = productIds[(buyerIndex * 7 + k * 11) % productIds.length];
      const review = reviewComments[(buyerIndex + k) % reviewComments.length];
      if (!productId || !review) continue;
      const exists = await prisma.review.findUnique({
        where: { productId_userId: { productId, userId: buyerId } },
        select: { id: true },
      });
      if (exists) continue;
      await prisma.review.create({
        data: { productId, userId: buyerId, ...review, createdAt: daysAgo(k * 9 + buyerIndex) },
      });
      reviewCount += 1;
    }
  }

  // Buy leads
  for (const [index, requirement] of requirements.entries()) {
    const buyer = buyers[index % buyers.length];
    if (!buyer) continue;
    await prisma.requirement.create({
      data: {
        buyerId: buyerIds[index % buyerIds.length] ?? null,
        categoryId: categoryIdBySlug.get(requirement.category) ?? null,
        title: requirement.title,
        description: requirement.description,
        quantity: requirement.quantity,
        unit: requirement.unit,
        budget: new Prisma.Decimal(requirement.budget),
        city: requirement.city,
        state: requirement.state,
        timeline: requirement.timeline,
        contactName: buyer.name,
        contactEmail: buyer.email,
        contactPhone: `+9190000${String(10100 + (index % buyers.length)).padStart(5, '0')}`,
        status: RequirementStatus.OPEN,
        createdAt: new Date(Date.now() - index * 5 * 3600 * 1000),
      },
    });
  }

  // CMS
  await prisma.banner.createMany({
    data: banners.map((banner, sortOrder) => ({
      title: banner.title,
      subtitle: banner.subtitle,
      image: cld(banner.image).url,
      ctaLabel: banner.ctaLabel,
      ctaHref: banner.ctaHref,
      sortOrder,
    })),
  });
  await prisma.brand.createMany({
    data: brands.map((name, sortOrder) => ({
      name,
      // Text-logo placeholder until real brand assets are uploaded through the admin panel.
      logo: `https://res.cloudinary.com/demo/image/upload/w_320,h_120,c_fill/e_colorize:100,co_rgb:E8EEF1/l_text:Arial_34_bold:${encodeURIComponent(name.replace(/[,.]/g, ''))},co_rgb:003C48/sample.jpg`,
      sortOrder,
    })),
  });
  await prisma.testimonial.createMany({
    data: testimonials.map((t, sortOrder) => ({ ...t, sortOrder })),
  });
  await prisma.siteStat.createMany({
    data: siteStats.map((s, sortOrder) => ({ ...s, sortOrder })),
  });
  await prisma.cmsPage.createMany({ data: cmsPages });

  // Leads, conversations, quotations and notifications (Phase 1c)
  const leads = await seedLeads(prisma);

  // FAQs and admin moderation queues (Phase 2)
  const admin = await seedAdmin(prisma);

  // Plans, credit packs, paid sellers and lead credits (Phase 3)
  const billing = await seedBilling(prisma);

  // Seller analytics history, lead matches and response rates (Phase 3, after plans)
  const analytics = await seedAnalytics(prisma);

  // Seller websites, one per template, plus placeholder cases (Phase 4)
  const sites = await seedSites(prisma);

  console.warn(
    `Seeded ${categoryIdBySlug.size} categories, ${companies.length} companies, ${productCount} products, ` +
      `${reviewCount} reviews, ${requirements.length} buy leads, ${buyers.length} buyers, 1 admin, ` +
      `${leads.enquiries} enquiries, ${leads.quotations} quotations, ${leads.notifications} notifications, ` +
      `${leads.savedItems} saved items, ${admin.faqs} FAQs, 1 seller and 1 product awaiting review, ` +
      `${billing.plans} plans, ${billing.packs} credit packs, ${billing.subscriptions} paid sellers, ` +
      `${analytics.statDays} seller-days of analytics, ${analytics.matches} lead matches, ` +
      `${sites.sites} seller sites (keralaspice, suratsilk, moradabadbrass .localhost:3000).`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
