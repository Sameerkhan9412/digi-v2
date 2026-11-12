import { describe, expect, it } from 'vitest';
import {
  blockUserSchema,
  createBannerSchema,
  createCategorySchema,
  linkHrefSchema,
  moderateCompanySchema,
  moderateProductSchema,
  reorderSchema,
  slugSchema,
  updateBannerSchema,
  updateCategorySchema,
} from './admin';

const image = {
  url: 'https://res.cloudinary.com/demo/image/upload/v1/digimart360/dev/cms/2026-11/a.jpg',
  publicId: 'digimart360/dev/cms/2026-11/a',
};

const pathsOf = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((issue) => issue.path.join('.')) ?? [];

describe('admin moderation inputs', () => {
  it('needs a reason to reject or suspend, not to approve', () => {
    expect(moderateCompanySchema.safeParse({ action: 'approve' }).success).toBe(true);
    expect(pathsOf(moderateCompanySchema.safeParse({ action: 'reject' }))).toEqual(['reason']);
    expect(pathsOf(moderateCompanySchema.safeParse({ action: 'suspend', reason: 'no' }))).toEqual([
      'reason',
    ]);
    expect(
      moderateProductSchema.safeParse({ action: 'reject', reason: 'Photos are blurry' }).success,
    ).toBe(true);
  });

  it('requires a block reason and defaults suspendCompany to false', () => {
    expect(blockUserSchema.parse({ reason: 'Fake requirements' })).toEqual({
      reason: 'Fake requirements',
      suspendCompany: false,
    });
    expect(blockUserSchema.safeParse({}).success).toBe(false);
  });

  it('rejects duplicate ids when reordering', () => {
    expect(reorderSchema.safeParse({ ids: ['a', 'b'] }).success).toBe(true);
    expect(reorderSchema.safeParse({ ids: ['a', 'a'] }).success).toBe(false);
  });
});

describe('admin content inputs', () => {
  it('accepts internal paths and https links only', () => {
    for (const ok of [
      '/post-requirement',
      '/category/textiles?city=Surat',
      'https://example.com',
    ]) {
      expect(linkHrefSchema.safeParse(ok).success).toBe(true);
    }
    for (const bad of ['//evil.example', 'javascript:alert(1)', 'http://example.com', 'about']) {
      expect(linkHrefSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('normalises slugs and rejects bad ones', () => {
    expect(slugSchema.parse(' Brass-Lamps ')).toBe('brass-lamps');
    expect(slugSchema.safeParse('brass--lamps').success).toBe(false);
    expect(slugSchema.safeParse('brass lamps').success).toBe(false);
  });

  it('needs a link when a banner has a button label', () => {
    expect(
      pathsOf(createBannerSchema.safeParse({ title: 'Diwali offers', image, ctaLabel: 'Shop' })),
    ).toEqual(['ctaHref']);
    expect(
      createBannerSchema.safeParse({
        title: 'Diwali offers',
        image,
        ctaLabel: 'Shop',
        ctaHref: '/category/brass',
      }).success,
    ).toBe(true);
    // On update, an unchanged link (undefined) is fine; clearing it is not.
    expect(updateBannerSchema.safeParse({ ctaLabel: 'Shop' }).success).toBe(true);
    expect(pathsOf(updateBannerSchema.safeParse({ ctaLabel: 'Shop', ctaHref: null }))).toEqual([
      'ctaHref',
    ]);
  });

  it('defaults new categories and checks the spec template', () => {
    expect(createCategorySchema.parse({ name: 'Brass Lamps' })).toMatchObject({
      parentId: null,
      isTrending: false,
      isActive: true,
      specTemplate: [],
    });
    expect(
      createCategorySchema.safeParse({ name: 'Lamps', specTemplate: ['Height', 'height'] }).success,
    ).toBe(false);
    expect(updateCategorySchema.safeParse({}).success).toBe(false);
    expect(updateCategorySchema.parse({ description: '' })).toEqual({ description: null });
  });
});
