import { updateSiteSchema } from '@digimart/shared';
import { describe, expect, it } from 'vitest';
import {
  friendlyError,
  moveItem,
  sameDraft,
  sectionRows,
  type ThemeDraft,
  toggleSection,
  toUpdate,
} from './editor';

const IMAGE = 'https://res.cloudinary.com/demo/image/upload/a.jpg';

const draft = (over: Partial<ThemeDraft> = {}): ThemeDraft => ({
  template: 'classic-industrial',
  version: 'v1',
  colors: { primary: '#009a5e', accent: '#eb6a0a' },
  heroBanners: [],
  sections: ['hero', 'about', 'featured', 'categories', 'certificates', 'contact'],
  gallery: true,
  galleryImages: [],
  certificates: [],
  contact: { showPhone: true, showEmail: true, showAddress: true },
  social: {},
  seo: {},
  ...over,
});

describe('toUpdate', () => {
  it('produces a body the API accepts, clearing blank optional text', () => {
    const body = toUpdate(
      draft({
        tagline: '  ',
        gaId: 'G-ABCD1234',
        social: { facebook: '', instagram: 'https://instagram.com/acme' },
        seo: { title: ' Acme ', description: '' },
      }),
      'acme',
    );
    expect(body).toMatchObject({
      tagline: null,
      gaId: 'G-ABCD1234',
      social: { instagram: 'https://instagram.com/acme' },
      seo: { title: 'Acme' },
      subdomain: 'acme',
    });
    expect(body.social).not.toHaveProperty('facebook');
    expect(updateSiteSchema.safeParse(body).success).toBe(true);
  });

  it('drops blank banner and certificate extras', () => {
    const body = toUpdate(
      draft({
        heroBanners: [
          { image: IMAGE, headline: ' Brass ', subtitle: '', ctaLabel: 'Shop', ctaHref: '' },
        ],
        certificates: [{ name: 'ISO 9001', issuer: '', image: '' }],
      }),
      null,
    );
    expect(body.heroBanners).toEqual([{ image: IMAGE, headline: 'Brass', ctaLabel: 'Shop' }]);
    expect(body.certificates).toEqual([{ name: 'ISO 9001' }]);
    expect(body).not.toHaveProperty('subdomain');
  });

  it('treats blank-only edits as no change', () => {
    expect(sameDraft(draft(), draft({ tagline: '   ', social: { x: '' } }))).toBe(true);
    expect(sameDraft(draft(), draft({ tagline: 'New' }))).toBe(false);
  });
});

describe('list and section helpers', () => {
  it('moves items and ignores out-of-range moves', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, 3)).toEqual(['a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c'], 1, -1)).toEqual(['a', 'b', 'c']);
  });

  it('lists visible sections in order, then hidden ones', () => {
    expect(sectionRows(['contact', 'hero'])).toEqual([
      { key: 'contact', visible: true },
      { key: 'hero', visible: true },
      { key: 'about', visible: false },
      { key: 'featured', visible: false },
      { key: 'categories', visible: false },
      { key: 'certificates', visible: false },
    ]);
  });

  it('shows a section at the end and hides it again', () => {
    expect(toggleSection(['hero'], 'about', true)).toEqual(['hero', 'about']);
    expect(toggleSection(['hero', 'about'], 'hero', false)).toEqual(['about']);
  });

  it('explains image errors plainly', () => {
    expect(friendlyError('heroBanners.0.image', 'Invalid URL')).toBe('Upload an image.');
    expect(friendlyError('tagline', 'Too long')).toBe('Too long');
  });
});
