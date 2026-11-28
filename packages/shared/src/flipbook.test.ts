import { describe, expect, it } from 'vitest';
import {
  clampSpread,
  FLIPBOOK_RULES,
  parseStoredConfig,
  parseStoredPages,
  renderedPages,
  welcomeMessage,
  updateFlipbookSchema,
} from './flipbook';

const config = {};
const cover = { id: 'a', type: 'cover', title: 'Acme' };

describe('updateFlipbookSchema', () => {
  it('accepts a minimal flipbook and fills config defaults', () => {
    const parsed = updateFlipbookSchema.parse({ title: 'T', pages: [cover], config });
    expect(parsed.config.theme).toBe('ocean');
    expect(parsed.config.music).toBe('none');
  });

  it('rejects duplicate page ids and too many pages', () => {
    expect(
      updateFlipbookSchema.safeParse({ title: 'T', pages: [cover, cover], config }).success,
    ).toBe(false);
    const many = Array.from({ length: FLIPBOOK_RULES.MAX_PAGES + 1 }, (_, i) => ({
      id: `p${i}`,
      type: 'text',
      heading: 'H',
      body: '',
    }));
    expect(updateFlipbookSchema.safeParse({ title: 'T', pages: many, config }).success).toBe(false);
  });

  it('needs an uploaded file for custom music, and only Cloudinary images', () => {
    expect(
      updateFlipbookSchema.safeParse({ title: 'T', pages: [cover], config: { music: 'custom' } })
        .success,
    ).toBe(false);
    const bad = {
      id: 'i',
      type: 'image',
      image: { url: 'https://evil.example/x.jpg', publicId: 'x' },
    };
    expect(updateFlipbookSchema.safeParse({ title: 'T', pages: [bad], config }).success).toBe(
      false,
    );
  });

  it('limits product pages to four products', () => {
    const page = { id: 'p', type: 'products', productIds: ['1', '2', '3', '4', '5'] };
    expect(updateFlipbookSchema.safeParse({ title: 'T', pages: [page], config }).success).toBe(
      false,
    );
  });
});

describe('stored data', () => {
  it('drops broken pages and falls back to default settings', () => {
    expect(parseStoredPages([cover, { type: 'nope' }, 7])).toHaveLength(1);
    expect(parseStoredPages('x')).toEqual([]);
    expect(parseStoredConfig({ theme: 'nope' }).theme).toBe('ocean');
  });
});

describe('book layout helpers', () => {
  it('pads to an even number of pages', () => {
    expect(renderedPages([cover as never])).toHaveLength(2);
    expect(renderedPages([cover as never, cover as never])).toHaveLength(2);
  });

  it('clamps a spread index into the book', () => {
    expect(clampSpread(-3, 6)).toBe(0);
    expect(clampSpread(99, 6)).toBe(5);
    expect(clampSpread(2, 6)).toBe(2);
  });
});

describe('welcome message', () => {
  const base = { text: '', language: 'en-IN' as const };

  it('greets by company name in English or Hindi by default', () => {
    expect(welcomeMessage('Guide Locks', base)).toContain('Welcome to Guide Locks');
    expect(welcomeMessage('Guide Locks', { ...base, language: 'hi-IN' })).toContain('Guide Locks');
  });

  it('uses the exporter text and fills in the company name', () => {
    expect(welcomeMessage('Acme', { ...base, text: 'Hello from {company}!' })).toBe(
      'Hello from Acme!',
    );
  });

  it('turns the welcome on by default for old flipbooks that have no setting', () => {
    expect(parseStoredConfig({ theme: 'royal' }).welcome.enabled).toBe(true);
  });
});
