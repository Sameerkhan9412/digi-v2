import { describe, expect, it } from 'vitest';
import {
  BULK_EXPORT_COLUMNS,
  BULK_TEMPLATE_COLUMNS,
  buildCategoryIndex,
  bulkImportRequestSchema,
  canonicalRow,
  formatSpecifications,
  isAcceptableImageUrl,
  normaliseHeader,
  parseAmount,
  parseBulkRow,
  parseImageUrls,
  parseSpecifications,
} from './bulk-products';

const categories = buildCategoryIndex([
  { id: 'c1', name: 'HDPE Granules', slug: 'hdpe-granules', parent: { name: 'Plastics' } },
  { id: 'c2', name: 'Pumps', slug: 'pumps', parent: { name: 'Machinery' } },
  { id: 'c3', name: 'Pumps', slug: 'pumps-agri', parent: { name: 'Agriculture' } },
]);

describe('headers', () => {
  it('maps spellings people use to the template columns', () => {
    expect(normaliseHeader('Product Name')).toBe('name');
    expect(normaliseHeader('Price Min (₹)')).toBe('price_min');
    expect(normaliseHeader('MOQ')).toBe('moq');
    expect(normaliseHeader('Min. Order Quantity')).toBe('moq');
  });
});

describe('cells', () => {
  it('reads Indian-formatted amounts', () => {
    expect(parseAmount('₹ 1,20,000.50')).toBe(120000.5);
    expect(parseAmount('Rs. 450')).toBe(450);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('cheap')).toBeNaN();
  });

  it('splits specifications and reports malformed pieces', () => {
    expect(parseSpecifications('Material: HDPE; Colour: Black')).toEqual({
      specs: [
        { label: 'Material', value: 'HDPE' },
        { label: 'Colour', value: 'Black' },
      ],
      bad: [],
    });
    expect(parseSpecifications('Material HDPE').bad).toEqual(['Material HDPE']);
  });
});

describe('parseBulkRow', () => {
  const good = { name: 'HDPE Granules Natural', category: 'HDPE Granules', price_min: '95' };

  it('builds a draft product from a valid row', () => {
    const result = parseBulkRow(
      { ...good, type: 'Product', specifications: 'Grade: A' },
      categories,
    );
    expect(result).toMatchObject({
      ok: true,
      input: { categoryId: 'c1', isService: false, priceMin: 95, publish: false, images: [] },
    });
  });

  it('accepts a slug or a Parent > Child path for the category', () => {
    expect(parseBulkRow({ ...good, category: 'hdpe-granules' }, categories).ok).toBe(true);
    expect(parseBulkRow({ ...good, category: 'Machinery > Pumps' }, categories)).toMatchObject({
      ok: true,
      input: { categoryId: 'c2' },
    });
  });

  it('refuses an ambiguous or unknown category', () => {
    const ambiguous = parseBulkRow({ ...good, category: 'Pumps' }, categories);
    expect(ambiguous.ok).toBe(false);
    const unknown = parseBulkRow({ ...good, category: 'Rockets' }, categories);
    expect(unknown).toMatchObject({ ok: false, errors: [{ field: 'category' }] });
  });

  it('collects every problem in a row, named by column', () => {
    const result = parseBulkRow(
      { name: 'ab', category: 'HDPE Granules', price_min: '500', price_max: '100', moq: '2.5' },
      categories,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.map((e) => e.field).sort()).toEqual(['moq']);
    }
    const second = parseBulkRow(
      { name: 'ab', category: 'HDPE Granules', price_min: '500', price_max: '100' },
      categories,
    );
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.errors.map((e) => e.field).sort()).toEqual(['name', 'price_max']);
  });

  it('requires a name', () => {
    const result = parseBulkRow({ category: 'HDPE Granules' }, categories);
    expect(result).toMatchObject({
      ok: false,
      errors: [{ field: 'name', message: 'Name is required' }],
    });
  });

  it('reads Service from the type column', () => {
    expect(parseBulkRow({ ...good, type: 'Service' }, categories)).toMatchObject({
      ok: true,
      input: { isService: true },
    });
    expect(parseBulkRow({ ...good, type: 'gadget' }, categories).ok).toBe(false);
  });

  it('ignores unknown columns', () => {
    expect(parseBulkRow({ ...good, sku: 'X1', Notes: 'hi' }, categories).ok).toBe(true);
  });
});

describe('request', () => {
  it('defaults to a dry run and caps the rows', () => {
    expect(bulkImportRequestSchema.parse({ rows: [{ name: 'x' }] }).dryRun).toBe(true);
    expect(bulkImportRequestSchema.safeParse({ rows: [] }).success).toBe(false);
    expect(
      bulkImportRequestSchema.safeParse({ rows: Array.from({ length: 201 }, () => ({})) }).success,
    ).toBe(false);
  });
});

describe('photo links', () => {
  it('accepts public https links and rejects anything Cloudinary should not be sent to', () => {
    expect(isAcceptableImageUrl('https://cdn.example.com/a/1.jpg?w=800')).toBe(true);
    for (const bad of [
      'http://cdn.example.com/1.jpg',
      'https://localhost/1.jpg',
      'https://127.0.0.1/1.jpg',
      'https://192.168.1.5/1.jpg',
      'https://intranet/1.jpg',
      'https://files.corp/1.jpg',
      'https://user:pass@cdn.example.com/1.jpg',
      'https://cdn.example.com:8443/1.jpg',
      'ftp://cdn.example.com/1.jpg',
      'not a link',
    ]) {
      expect(isAcceptableImageUrl(bad)).toBe(false);
    }
    expect(isAcceptableImageUrl(`https://cdn.example.com/${'a'.repeat(500)}`)).toBe(false);
  });

  it('splits links on | ; and white space, drops repeats, and reports the bad ones', () => {
    const { urls, bad } = parseImageUrls(
      'https://a.example.com/1.jpg | https://a.example.com/2.jpg;\nhttps://a.example.com/1.jpg http://nope.example.com/3.jpg',
    );
    expect(urls).toEqual(['https://a.example.com/1.jpg', 'https://a.example.com/2.jpg']);
    expect(bad).toEqual(['http://nope.example.com/3.jpg']);
    expect(parseImageUrls(undefined)).toEqual({ urls: [], bad: [] });
  });
});

describe('rows with photo links', () => {
  const base = { name: 'HDPE Granules Natural', category: 'HDPE Granules' };

  it('passes the links on with a new product', () => {
    const parsed = parseBulkRow({ ...base, Photos: 'https://a.example.com/1.jpg' }, categories);
    expect(parsed).toMatchObject({
      ok: true,
      action: 'create',
      imageUrls: ['https://a.example.com/1.jpg'],
    });
    if (parsed.ok && parsed.action === 'create') expect(parsed.input.images).toEqual([]);
  });

  it('names the column when a link is wrong, or there are too many', () => {
    const bad = parseBulkRow({ ...base, image_urls: 'http://a.example.com/1.jpg' }, categories);
    expect(bad).toMatchObject({ ok: false, errors: [{ field: 'image_urls' }] });
    const many = Array.from({ length: 7 }, (_, i) => `https://a.example.com/${i}.jpg`).join('|');
    expect(parseBulkRow({ ...base, image_urls: many }, categories)).toMatchObject({
      ok: false,
      errors: [{ field: 'image_urls', message: expect.stringContaining('at most 6') }],
    });
  });
});

describe('rows that update a product', () => {
  const id = 'cmwivqiyb006lthak1lczzr18';

  it('changes only the filled-in columns', () => {
    const parsed = parseBulkRow({ id, price_min: '₹ 640', brand: 'Malabar' }, categories);
    expect(parsed).toEqual({
      ok: true,
      action: 'update',
      productId: id,
      input: { priceMin: 640, brand: 'Malabar' },
      imageUrls: [],
    });
  });

  it('does not require the name and category that a new product needs', () => {
    expect(parseBulkRow({ id, description: 'Fresh crop, sun dried.' }, categories)).toMatchObject({
      ok: true,
      action: 'update',
    });
    expect(parseBulkRow({ name: 'No category here' }, categories)).toMatchObject({
      ok: false,
      errors: [{ field: 'category' }],
    });
  });

  it('moves a product to another category and replaces specifications when given', () => {
    const parsed = parseBulkRow(
      { product_id: id, category: 'Plastics > HDPE Granules', specifications: 'Grade: Film' },
      categories,
    );
    expect(parsed).toMatchObject({
      ok: true,
      action: 'update',
      input: { categoryId: 'c1', specs: [{ label: 'Grade', value: 'Film' }] },
    });
  });

  it('allows photos only, and refuses a row with nothing to change', () => {
    expect(
      parseBulkRow({ id, image_urls: 'https://a.example.com/1.jpg' }, categories),
    ).toMatchObject({
      ok: true,
      action: 'update',
      input: {},
      imageUrls: ['https://a.example.com/1.jpg'],
    });
    expect(parseBulkRow({ id }, categories)).toMatchObject({
      ok: false,
      errors: [{ field: 'row', message: expect.stringContaining('Nothing to change') }],
    });
  });

  it('checks the same rules as the product form, and the id itself', () => {
    expect(parseBulkRow({ id, price_min: 'cheap' }, categories)).toMatchObject({
      ok: false,
      errors: [{ field: 'price_min' }],
    });
    expect(parseBulkRow({ id: 'x y', brand: 'A' }, categories)).toMatchObject({
      ok: false,
      errors: [{ field: 'id' }],
    });
    expect(parseBulkRow({ id, name: 'A' }, categories)).toMatchObject({
      ok: false,
      errors: [{ field: 'name' }],
    });
  });
});

describe('columns', () => {
  it('keeps id out of the blank template and the status out of the upload', () => {
    expect(BULK_TEMPLATE_COLUMNS).not.toContain('id');
    expect(BULK_TEMPLATE_COLUMNS).toContain('image_urls');
    expect(BULK_EXPORT_COLUMNS[0]).toBe('id');
    expect(BULK_EXPORT_COLUMNS.at(-1)).toBe('status');
    expect(BULK_EXPORT_COLUMNS).not.toContain('image_urls');
    expect(canonicalRow({ id: 'abc', status: 'ACTIVE', name: 'x' })).toEqual({
      id: 'abc',
      name: 'x',
    });
  });

  it('writes specifications the way the importer reads them back', () => {
    const text = formatSpecifications([
      { label: 'Grade', value: 'Injection' },
      { label: 'Packing: size', value: '25 kg; bag' },
    ]);
    expect(text).toBe('Grade: Injection; Packing  size: 25 kg, bag');
    expect(parseSpecifications(text).bad).toEqual([]);
  });
});
