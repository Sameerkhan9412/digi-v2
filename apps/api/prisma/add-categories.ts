/**
 * Adds the extended B2B category tree (prisma/data/extended-categories.json) to the database.
 * Safe to run more than once and on any environment: it only ever adds categories, matching
 * existing ones by slug (or, for parents, by name), and never changes or removes anything.
 *
 *   pnpm --filter @digimart/api db:categories            # apply
 *   DRY_RUN=1 pnpm --filter @digimart/api db:categories  # show what would be added
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';

interface ParentEntry {
  slug: string;
  name: string;
  icon?: string;
  description?: string;
  extend?: boolean;
  children: string[];
}

const prisma = new PrismaClient();
const dryRun = Boolean(process.env.DRY_RUN);

const slugify = (name: string): string =>
  name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

function loadTree(): ParentEntry[] {
  const candidates = [
    resolve(__dirname, 'data', 'extended-categories.json'),
    resolve(process.cwd(), 'prisma', 'data', 'extended-categories.json'),
  ];
  for (const file of candidates) {
    try {
      return (JSON.parse(readFileSync(file, 'utf8')) as { parents: ParentEntry[] }).parents;
    } catch {
      // try the next location
    }
  }
  throw new Error('prisma/data/extended-categories.json not found');
}

async function main(): Promise<void> {
  const tree = loadTree();
  const all = await prisma.category.findMany({
    select: { id: true, name: true, slug: true, parentId: true, sortOrder: true },
  });
  const slugs = new Set(all.map((c) => c.slug));
  let parentsAdded = 0;
  let childrenAdded = 0;
  let skipped = 0;

  for (const [index, entry] of tree.entries()) {
    let parent =
      all.find((c) => c.slug === entry.slug) ??
      all.find((c) => c.parentId === null && c.name.toLowerCase() === entry.name.toLowerCase());

    if (!parent) {
      if (dryRun) {
        console.warn(`+ parent  ${entry.name}`);
        parent = {
          id: `dry-${entry.slug}`,
          name: entry.name,
          slug: entry.slug,
          parentId: null,
          sortOrder: 0,
        };
      } else {
        const created = await prisma.category.create({
          data: {
            name: entry.name,
            slug: entry.slug,
            icon: entry.icon ?? null,
            description: entry.description ?? null,
            seoIntro: entry.description
              ? `${entry.description} Compare prices, connect with verified suppliers and get quotes on Digimart 360.`
              : null,
            sortOrder: 200 + index,
            specTemplate: [],
          },
          select: { id: true, name: true, slug: true, parentId: true, sortOrder: true },
        });
        parent = created;
        all.push(created);
      }
      slugs.add(entry.slug);
      parentsAdded += 1;
    }

    const siblings = all.filter((c) => c.parentId === parent.id);
    const siblingNames = new Set(siblings.map((c) => c.name.toLowerCase()));
    let order = siblings.reduce((max, c) => Math.max(max, c.sortOrder), -1) + 1;

    for (const childName of entry.children) {
      const slug = slugify(childName);
      if (slugs.has(slug) || siblingNames.has(childName.toLowerCase())) {
        skipped += 1;
        continue;
      }
      if (!dryRun) {
        const created = await prisma.category.create({
          data: { name: childName, slug, parentId: parent.id, sortOrder: order, specTemplate: [] },
          select: { id: true, name: true, slug: true, parentId: true, sortOrder: true },
        });
        all.push(created);
      }
      slugs.add(slug);
      siblingNames.add(childName.toLowerCase());
      order += 1;
      childrenAdded += 1;
    }
  }

  console.warn(
    `${dryRun ? '[dry run] would add' : 'Added'} ${parentsAdded} parent categories and ` +
      `${childrenAdded} subcategories (${skipped} already existed).`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
