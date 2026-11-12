import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { cloudinaryDestroy, cloudinarySignature } from './cloudinary';

describe('cloudinarySignature', () => {
  it('matches the documented algorithm (sorted params + secret, SHA-1)', () => {
    // Example from Cloudinary's "Generating authentication signatures" guide.
    const signature = cloudinarySignature(
      {
        eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
        public_id: 'sample_image',
        timestamp: 1315060510,
      },
      'abcd',
    );
    expect(signature).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });

  it('ignores api_key, file and empty values', () => {
    const base = cloudinarySignature({ folder: 'a', timestamp: 1 }, 's');
    expect(
      cloudinarySignature({ folder: 'a', timestamp: 1, api_key: 'k', file: 'x', tags: '' }, 's'),
    ).toBe(base);
    expect(base).toBe(createHash('sha1').update('folder=a&timestamp=1s').digest('hex'));
  });
});

describe('cloudinaryDestroy', () => {
  it('posts a signed destroy request', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ result: 'ok' }), { status: 200 }));
    const result = await cloudinaryDestroy(
      { cloudName: 'demo', apiKey: 'key', apiSecret: 'secret' },
      'digimart/p/1',
      'image',
      fetchImpl,
    );
    expect(result).toBe('ok');
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.cloudinary.com/v1_1/demo/image/destroy');
    const body = init.body as URLSearchParams;
    expect(body.get('public_id')).toBe('digimart/p/1');
    expect(body.get('api_key')).toBe('key');
    expect(body.get('signature')).toMatch(/^[0-9a-f]{40}$/);
  });
});
