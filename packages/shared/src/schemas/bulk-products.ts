import { z } from 'zod';
import { createProductSchema } from './seller';

/**
 * Bulk product upload (ADR-0022). The client reads the CSV or Excel file and sends the rows as
 * JSON; the API validates every row with the same rules as `POST /seller/products` and creates
 * the valid ones as drafts. Keeping files out of the API means the web app and the Android app
 * share one contract, and nothing binary ever crosses the proxy.
 */
export const BULK_PRODUCTS = {
  /** Rows per request. Larger files are split by the client. */
  MAX_ROWS: 200,
  MAX_COLUMNS: 30,
  MAX_CELL_LENGTH: 8100,
} as const;

/** Template columns, in order. The first row of the file holds these names. */
export const BULK_COLUMNS = [
  'name',
  'category',
  'type',
  'description',
  'price_min',
  'price_max',
  'price_unit',
  'moq',
  'moq_unit',
  'brand',
  'specifications',
] as const;
export type BulkColumn = (typeof BULK_COLUMNS)[number];

/** Extra header spellings people use. Keys are normalised (see `normaliseHeader`). */
const HEADER_ALIASES: Record<string, BulkColumn> = {
  product_name: 'name',
  product: 'name',
  title: 'name',
  subcategory: 'category',
  category_name: 'category',
  product_or_service: 'type',
  kind: 'type',
  details: 'description',
  min_price: 'price_min',
  price_from: 'price_min',
  price: 'price_min',
  max_price: 'price_max',
  price_to: 'price_max',
  unit: 'price_unit',
  min_order_quantity: 'moq',
  minimum_order_quantity: 'moq',
  min_order: 'moq',
  moq_quantity: 'moq',
  min_order_unit: 'moq_unit',
  brand_name: 'brand',
  specs: 'specifications',
  specification: 'specifications',
};

/** "Price Min (₹)" → "price_min"; unknown headers come back as-is, normalised. */
export function normaliseHeader(header: string): string {
  const key = header
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return HEADER_ALIASES[key] ?? key;
}

/** Known columns only, keyed by canonical name; blank cells are dropped. */
export function canonicalRow(raw: Record<string, unknown>): Partial<Record<BulkColumn, string>> {
  const known = new Set<string>(BULK_COLUMNS);
  const out: Partial<Record<BulkColumn, string>> = {};
  for (const [header, value] of Object.entries(raw)) {
    const key = normaliseHeader(header);
    if (!known.has(key)) continue;
    const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value : '';
    const trimmed = text.trim();
    if (trimmed && out[key as BulkColumn] === undefined) out[key as BulkColumn] = trimmed;
  }
  return out;
}

/* ───────────── categories ───────────── */

export interface BulkCategory {
  id: string;
  name: string;
  slug: string;
  parent: { name: string } | null;
}

/** Lower-cased lookup keys → category ids. A key with several ids is ambiguous. */
export type CategoryIndex = Map<string, string[]>;

export function buildCategoryIndex(categories: readonly BulkCategory[]): CategoryIndex {
  const index: CategoryIndex = new Map();
  const add = (key: string, id: string) => {
    const k = key.trim().toLowerCase();
    index.set(k, [...(index.get(k) ?? []), id]);
  };
  for (const category of categories) {
    add(category.slug, category.id);
    add(category.name, category.id);
    if (category.parent) add(`${category.parent.name} > ${category.name}`, category.id);
  }
  return index;
}

/* ───────────── one row ───────────── */

export interface RowError {
  field: string;
  message: string;
}

export type ParsedRow =
  { ok: true; input: z.output<typeof createProductSchema> } | { ok: false; errors: RowError[] };

/** "₹ 1,20,000.50" → 120000.5; null when blank; NaN when not a number. */
export function parseAmount(text: string | undefined): number | null {
  if (!text) return null;
  const cleaned = text.replace(/[₹,\s]|rs\.?|inr/gi, '');
  if (cleaned === '') return null;
  return /^\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : Number.NaN;
}

/** "Material: HDPE; Colour: Black" or one pair per line. */
export function parseSpecifications(text: string | undefined): {
  specs: { label: string; value: string }[];
  bad: string[];
} {
  const specs: { label: string; value: string }[] = [];
  const bad: string[] = [];
  for (const part of (text ?? '').split(/[;\n]+/)) {
    const piece = part.trim();
    if (!piece) continue;
    const cut = piece.indexOf(':');
    const label = cut > 0 ? piece.slice(0, cut).trim() : '';
    const value = cut > 0 ? piece.slice(cut + 1).trim() : '';
    if (label && value) specs.push({ label, value });
    else bad.push(piece);
  }
  return { specs, bad };
}

const FIELD_FOR_COLUMN: Record<string, BulkColumn> = {
  name: 'name',
  categoryId: 'category',
  isService: 'type',
  description: 'description',
  priceMin: 'price_min',
  priceMax: 'price_max',
  priceUnit: 'price_unit',
  moq: 'moq',
  moqUnit: 'moq_unit',
  brand: 'brand',
  specs: 'specifications',
};

/**
 * Turns one file row into a product the API can create, or lists what is wrong with it, using
 * the column names the seller sees. Always a draft: images are added afterwards.
 */
export function parseBulkRow(raw: Record<string, unknown>, categories: CategoryIndex): ParsedRow {
  const row = canonicalRow(raw);
  const errors: RowError[] = [];

  let categoryId = '';
  if (!row.category) {
    errors.push({ field: 'category', message: 'Category is required' });
  } else {
    const ids = categories.get(row.category.toLowerCase());
    if (!ids) {
      errors.push({
        field: 'category',
        message: `"${row.category}" is not a category you can list in. Use a subcategory name from the Categories sheet`,
      });
    } else if (ids.length > 1) {
      errors.push({
        field: 'category',
        message: `"${row.category}" matches several categories. Write it as "Parent > ${row.category}"`,
      });
    } else {
      categoryId = ids[0]!;
    }
  }

  const type = (row.type ?? 'product').toLowerCase();
  if (!['product', 'products', 'goods', 'service', 'services'].includes(type)) {
    errors.push({ field: 'type', message: 'Type must be Product or Service' });
  }

  const amounts = {
    price_min: parseAmount(row.price_min),
    price_max: parseAmount(row.price_max),
    moq: parseAmount(row.moq),
  };
  for (const [field, value] of Object.entries(amounts)) {
    if (value !== null && Number.isNaN(value)) {
      errors.push({ field, message: 'Enter a plain number, for example 1250.50' });
    }
  }
  if (amounts.moq !== null && !Number.isNaN(amounts.moq) && !Number.isInteger(amounts.moq)) {
    errors.push({ field: 'moq', message: 'Minimum order quantity must be a whole number' });
  }

  const { specs, bad } = parseSpecifications(row.specifications);
  if (bad.length > 0) {
    errors.push({
      field: 'specifications',
      message: `Write specifications as "Label: Value; Label: Value". Check: ${bad[0]!.slice(0, 40)}`,
    });
  }
  if (errors.length > 0) return { ok: false, errors };

  const parsed = createProductSchema.safeParse({
    name: row.name ?? '',
    categoryId,
    isService: type.startsWith('service'),
    description: row.description,
    priceMin: amounts.price_min,
    priceMax: amounts.price_max,
    priceUnit: row.price_unit,
    moq: amounts.moq,
    moqUnit: row.moq_unit,
    brand: row.brand,
    specs,
    images: [],
    publish: false,
  });
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => {
        const head = String(issue.path[0] ?? '');
        return {
          field: FIELD_FOR_COLUMN[head] ?? (head || 'row'),
          message: head === 'name' && !row.name ? 'Name is required' : issue.message,
        };
      }),
    };
  }
  return { ok: true, input: parsed.data };
}

/* ───────────── API contract ───────────── */

const cell = z.union([z.string().max(BULK_PRODUCTS.MAX_CELL_LENGTH), z.number(), z.null()]);

/** `POST /seller/products/import`. `dryRun` validates and reports without creating anything. */
export const bulkImportRequestSchema = z.object({
  dryRun: z.boolean().default(true),
  rows: z
    .array(
      z
        .record(z.string().max(80), cell)
        .refine((r) => Object.keys(r).length <= BULK_PRODUCTS.MAX_COLUMNS),
    )
    .min(1)
    .max(BULK_PRODUCTS.MAX_ROWS),
});
export type BulkImportRequest = z.input<typeof bulkImportRequestSchema>;

export const bulkRowResultSchema = z.object({
  /** 1-based position in the request, so clients can add their own header offset. */
  row: z.int().positive(),
  name: z.string(),
  status: z.enum(['ok', 'error', 'created']),
  errors: z.array(z.object({ field: z.string(), message: z.string() })),
  productId: z.string().nullable(),
});
export type BulkRowResult = z.output<typeof bulkRowResultSchema>;

export const bulkImportResultSchema = z.object({
  dryRun: z.boolean(),
  total: z.int(),
  valid: z.int(),
  invalid: z.int(),
  created: z.int(),
  /** Free product slots left on the plan before this request. */
  slotsLeft: z.int(),
  rows: z.array(bulkRowResultSchema),
});
export type BulkImportResult = z.output<typeof bulkImportResultSchema>;
