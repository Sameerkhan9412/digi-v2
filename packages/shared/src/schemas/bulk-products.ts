import { z } from 'zod';
import { PAGINATION } from '../constants';
import { paginationQuery } from './common';
import { createProductSchema, updateProductSchema } from './seller';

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
  /** Photo links per row; the product itself holds at most SELLER_RULES.MAX_PRODUCT_IMAGES. */
  MAX_IMAGE_URLS: 6,
  MAX_URL_LENGTH: 500,
  /** Rows per page of `GET /seller/product-export` (the largest page the API serves). */
  EXPORT_PAGE_SIZE: 50,
} as const;

/**
 * Every column the importer understands, in the order the export writes them. The first row of
 * the file holds these names. `id` is only filled by the export: a row with an id updates that
 * product, a row without one creates a new product (ADR-0025).
 */
export const BULK_COLUMNS = [
  'id',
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
  'image_urls',
] as const;
export type BulkColumn = (typeof BULK_COLUMNS)[number];

/** The blank template has no `id` column: everything in it is a new product. */
export const BULK_TEMPLATE_COLUMNS = BULK_COLUMNS.filter((column) => column !== 'id');

/** The export adds a read-only `status` column (ignored when the file is uploaded again). */
export const BULK_EXPORT_COLUMNS = [...BULK_COLUMNS.filter((c) => c !== 'image_urls'), 'status'];

/** Extra header spellings people use. Keys are normalised (see `normaliseHeader`). */
const HEADER_ALIASES: Record<string, BulkColumn> = {
  product_id: 'id',
  photos: 'image_urls',
  photo_urls: 'image_urls',
  photo_links: 'image_urls',
  images: 'image_urls',
  image_links: 'image_urls',
  image_url: 'image_urls',
  image: 'image_urls',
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

/** A row that creates a product (no id) or updates one (id given). */
export type ParsedRow =
  | {
      ok: true;
      action: 'create';
      input: z.output<typeof createProductSchema>;
      imageUrls: string[];
    }
  | {
      ok: true;
      action: 'update';
      productId: string;
      /** Only the columns that were filled in; a blank cell leaves the product as it is. */
      input: Partial<z.output<typeof updateProductSchema>>;
      imageUrls: string[];
    }
  | { ok: false; errors: RowError[] };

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

/**
 * A photo link the worker may hand to Cloudinary to fetch: https, no login in the URL, a real
 * public host name (no IP address, localhost or internal name). Cloudinary does the fetching,
 * so this is a first filter and not the only defence.
 */
export function isAcceptableImageUrl(value: string): boolean {
  if (value.length > BULK_PRODUCTS.MAX_URL_LENGTH) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  if (url.port && url.port !== '443') return false;
  const host = url.hostname.toLowerCase();
  if (!host.includes('.') || host.startsWith('[') || host.includes(':')) return false;
  if (/^[0-9.]+$/.test(host)) return false;
  return !/(^|\.)(localhost|local|internal|lan|home|corp)$/.test(host);
}

/** "https://a.com/1.jpg | https://a.com/2.jpg": links separated by | ; or white space. */
export function parseImageUrls(text: string | undefined): { urls: string[]; bad: string[] } {
  const urls: string[] = [];
  const bad: string[] = [];
  for (const piece of (text ?? '').split(/[\s|;]+/)) {
    if (!piece) continue;
    if (!isAcceptableImageUrl(piece)) bad.push(piece);
    else if (!urls.includes(piece)) urls.push(piece);
  }
  return { urls, bad };
}

/** "Material: HDPE; Colour: Black", the way the template and the export write specifications. */
export function formatSpecifications(specs: readonly { label: string; value: string }[]): string {
  return specs
    .map((spec) => `${spec.label.replace(/[;:]/g, ' ')}: ${spec.value.replace(/;/g, ',')}`)
    .join('; ');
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
 * Turns one file row into a product the API can create or update, or lists what is wrong with it,
 * using the column names the seller sees. New products are always drafts; updates never publish,
 * unpublish or remove photos. Photo links are returned for the worker to import afterwards.
 */
export function parseBulkRow(raw: Record<string, unknown>, categories: CategoryIndex): ParsedRow {
  const row = canonicalRow(raw);
  const errors: RowError[] = [];
  const productId = row.id;
  const updating = productId !== undefined;

  if (updating && !/^[A-Za-z0-9_-]{8,40}$/.test(productId)) {
    errors.push({
      field: 'id',
      message: 'The id is not valid. Leave it blank to add a new product',
    });
  }

  let categoryId = '';
  if (!row.category) {
    if (!updating) errors.push({ field: 'category', message: 'Category is required' });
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

  const photos = parseImageUrls(row.image_urls);
  if (photos.bad.length > 0) {
    errors.push({
      field: 'image_urls',
      message: `Photo links must be public https addresses, separated by |. Check: ${photos.bad[0]!.slice(0, 50)}`,
    });
  } else if (photos.urls.length > BULK_PRODUCTS.MAX_IMAGE_URLS) {
    errors.push({
      field: 'image_urls',
      message: `Add at most ${BULK_PRODUCTS.MAX_IMAGE_URLS} photo links per product`,
    });
  }
  if (errors.length > 0) return { ok: false, errors };

  const toIssues = (issues: readonly { path: PropertyKey[]; message: string }[]): RowError[] =>
    issues.map((issue) => {
      const head = String(issue.path[0] ?? '');
      return {
        field: FIELD_FOR_COLUMN[head] ?? (head || 'row'),
        message: head === 'name' && !row.name ? 'Name is required' : issue.message,
      };
    });

  if (updating) {
    const patch: Record<string, unknown> = {};
    if (row.name !== undefined) patch.name = row.name;
    if (categoryId) patch.categoryId = categoryId;
    if (row.type !== undefined) patch.isService = type.startsWith('service');
    if (row.description !== undefined) patch.description = row.description;
    if (amounts.price_min !== null) patch.priceMin = amounts.price_min;
    if (amounts.price_max !== null) patch.priceMax = amounts.price_max;
    if (row.price_unit !== undefined) patch.priceUnit = row.price_unit;
    if (amounts.moq !== null) patch.moq = amounts.moq;
    if (row.moq_unit !== undefined) patch.moqUnit = row.moq_unit;
    if (row.brand !== undefined) patch.brand = row.brand;
    if (row.specifications !== undefined) patch.specs = specs;

    if (Object.keys(patch).length === 0) {
      if (photos.urls.length === 0) {
        return {
          ok: false,
          errors: [{ field: 'row', message: 'Nothing to change: fill in a column besides id' }],
        };
      }
      return { ok: true, action: 'update', productId, input: {}, imageUrls: photos.urls };
    }
    const parsed = updateProductSchema.safeParse(patch);
    if (!parsed.success) return { ok: false, errors: toIssues(parsed.error.issues) };
    return {
      ok: true,
      action: 'update',
      productId,
      input: parsed.data,
      imageUrls: photos.urls,
    };
  }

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
  if (!parsed.success) return { ok: false, errors: toIssues(parsed.error.issues) };
  return { ok: true, action: 'create', input: parsed.data, imageUrls: photos.urls };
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
  status: z.enum(['ok', 'error', 'created', 'updated']),
  /** What the row does when it is valid: add a new product or change an existing one. */
  action: z.enum(['create', 'update']).nullable(),
  errors: z.array(z.object({ field: z.string(), message: z.string() })),
  productId: z.string().nullable(),
  /** Photo links accepted for the worker to import (they arrive a moment after the import). */
  photos: z.int(),
});
export type BulkRowResult = z.output<typeof bulkRowResultSchema>;

export const bulkImportResultSchema = z.object({
  dryRun: z.boolean(),
  total: z.int(),
  valid: z.int(),
  invalid: z.int(),
  created: z.int(),
  updated: z.int(),
  /** Free product slots left on the plan before this request. */
  slotsLeft: z.int(),
  rows: z.array(bulkRowResultSchema),
});
export type BulkImportResult = z.output<typeof bulkImportResultSchema>;

/* ───────────── export ───────────── */

/**
 * `GET /seller/product-export?page=`: the seller's products in the upload's column layout (see
 * BULK_EXPORT_COLUMNS), so a file can be downloaded, edited and uploaded again. Values are text;
 * `image_urls` is left out (photos already on a product stay as they are), and `status` is for
 * reading only. Paginated like every list: at most 50 rows a page.
 */
export const bulkExportRowSchema = z.record(z.string(), z.string());
export type BulkExportRow = z.output<typeof bulkExportRowSchema>;

/** `GET /seller/product-export` takes the usual `page` or `cursor`, with the largest page by default. */
export const bulkExportQuerySchema = z.object({
  ...paginationQuery,
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(PAGINATION.MAX_LIMIT)
    .default(BULK_PRODUCTS.EXPORT_PAGE_SIZE),
});
export type BulkExportQuery = z.output<typeof bulkExportQuerySchema>;
