import { describe, expect, it } from 'vitest';
import {
  buildCategoryIndex,
  bulkImportRequestSchema,
  normaliseHeader,
  parseAmount,
  parseBulkRow,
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
