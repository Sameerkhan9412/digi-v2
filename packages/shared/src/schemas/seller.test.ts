import { describe, expect, it } from 'vitest';
import {
  createCompanySchema,
  createProductSchema,
  profileCompleteness,
  updateCompanySchema,
  updateProductSchema,
} from './seller';

const company = {
  name: 'Shree Ganesh Polymers',
  businessType: 'MANUFACTURER',
  city: 'Ahmedabad',
  state: 'Gujarat',
} as const;

describe('createCompanySchema', () => {
  it('normalises registrations and applies defaults', () => {
    const parsed = createCompanySchema.parse({
      ...company,
      gstNumber: ' 24aaacs1234a1z5 ',
      panNumber: 'aaacs1234a',
      phone: '98765 43210',
      pincode: '380015',
    });
    expect(parsed).toMatchObject({
      gstNumber: '24AAACS1234A1Z5',
      panNumber: 'AAACS1234A',
      phone: '+919876543210',
      pincode: '380015',
      isExporter: false,
      exportCountries: [],
    });
  });

  it('treats empty optional fields as cleared', () => {
    const parsed = createCompanySchema.parse({ ...company, gstNumber: '', pincode: '', about: '' });
    expect(parsed).toMatchObject({ gstNumber: null, pincode: null, about: null });
  });

  it('rejects malformed registrations and future years', () => {
    const result = createCompanySchema.safeParse({
      ...company,
      gstNumber: '24AAACS1234',
      panNumber: '1234',
      pincode: '012345',
      yearEstablished: new Date().getFullYear() + 1,
    });
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((issue) => issue.path.join('.'));
    expect(paths).toEqual(
      expect.arrayContaining(['gstNumber', 'panNumber', 'pincode', 'yearEstablished']),
    );
  });
});

describe('updateCompanySchema', () => {
  it('rejects an empty update and non-Cloudinary logos', () => {
    expect(updateCompanySchema.safeParse({}).success).toBe(false);
    expect(
      updateCompanySchema.safeParse({ logo: { url: 'https://evil.example/x.png', publicId: 'x' } })
        .success,
    ).toBe(false);
    expect(updateCompanySchema.parse({ logo: null })).toEqual({ logo: null });
  });
});

describe('product schemas', () => {
  const product = { name: 'HDPE Granules', categoryId: 'cat_1' };

  it('defaults to a draft goods listing', () => {
    expect(createProductSchema.parse(product)).toMatchObject({
      isService: false,
      images: [],
      specs: [],
      publish: false,
    });
  });

  it('checks price order, decimals, duplicate images and spec labels', () => {
    const result = createProductSchema.safeParse({
      ...product,
      priceMin: 120.5,
      priceMax: 99.999,
      images: [
        { url: 'https://res.cloudinary.com/demo/image/upload/a.jpg', publicId: 'a' },
        { url: 'https://res.cloudinary.com/demo/image/upload/a.jpg', publicId: 'a' },
      ],
      specs: [
        { label: 'Grade', value: 'HM' },
        { label: 'grade', value: 'LD' },
      ],
    });
    const paths = result.error?.issues.map((issue) => issue.path.join('.'));
    expect(paths).toEqual(expect.arrayContaining(['priceMax', 'images', 'specs.1.label']));
    expect(createProductSchema.safeParse({ ...product, priceMin: 12.34 }).success).toBe(true);
  });

  it('allows clearing optional fields on update', () => {
    expect(updateProductSchema.parse({ priceMin: null, brand: '' })).toEqual({
      priceMin: null,
      brand: null,
    });
    expect(updateProductSchema.safeParse({}).success).toBe(false);
  });
});

describe('profileCompleteness', () => {
  it('weights filled fields and lists what is missing', () => {
    expect(profileCompleteness({}).percent).toBe(0);
    const partial = profileCompleteness({ logo: 'x', about: 'We make things', products: 3 });
    expect(partial.percent).toBe(45);
    expect(partial.missing.map((m) => m.key)).not.toContain('logo');
    expect(partial.missing.map((m) => m.key)).toContain('gstNumber');
    expect(profileCompleteness({ products: 0 }).missing.map((m) => m.key)).toContain('products');
  });
});
