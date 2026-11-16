import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  CloudinaryRequestError,
  cloudinaryDestroy,
  cloudinarySignature,
  cloudinaryUploadFromUrl,
} from './cloudinary';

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

describe('cloudinaryUploadFromUrl', () => {
  const credentials = { cloudName: 'demo', apiKey: 'key', apiSecret: 'secret' };
  const options = {
    url: 'https://cdn.example.com/1.jpg',
    publicId: 'digimart360/test/companies/c1/products/abc',
    maxBytes: 5 * 1024 * 1024,
    formats: ['jpg', 'png'],
  };
  const answer = (status: number, json: unknown) =>
    vi.fn().mockResolvedValue({ ok: status < 400, status, json: () => Promise.resolve(json) });

  it('sends the link and a signature that covers the options, never the link or key', async () => {
    const fetchImpl = answer(200, {
      public_id: options.publicId,
      secure_url: 'https://res.cloudinary.com/demo/image/upload/v1/x.jpg',
      bytes: 1234,
    });
    const result = await cloudinaryUploadFromUrl(credentials, options, fetchImpl);
    expect(result).toEqual({
      publicId: options.publicId,
      secureUrl: 'https://res.cloudinary.com/demo/image/upload/v1/x.jpg',
      bytes: 1234,
    });
    const [endpoint, init] = fetchImpl.mock.calls[0]!;
    expect(endpoint).toBe('https://api.cloudinary.com/v1_1/demo/image/upload');
    const body = init.body as URLSearchParams;
    expect(body.get('file')).toBe(options.url);
    expect(body.get('public_id')).toBe(options.publicId);
    expect(body.get('allowed_formats')).toBe('jpg,png');
    const expected = cloudinarySignature(
      {
        allowed_formats: 'jpg,png',
        overwrite: 'false',
        public_id: options.publicId,
        timestamp: body.get('timestamp') as string,
      },
      'secret',
    );
    expect(body.get('signature')).toBe(expected);
  });

  it('treats a 4xx answer as a bad link, and anything else as worth retrying', async () => {
    await expect(
      cloudinaryUploadFromUrl(credentials, options, answer(400, { error: { message: 'bad' } })),
    ).rejects.toBeInstanceOf(CloudinaryRequestError);
    for (const status of [429, 500, 503]) {
      const error = await cloudinaryUploadFromUrl(credentials, options, answer(status, {})).catch(
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(CloudinaryRequestError);
    }
  });

  it('rejects an image that is too large and an answer it does not understand', async () => {
    const big = answer(200, {
      public_id: 'a',
      secure_url: 'https://res.cloudinary.com/demo/x.jpg',
      bytes: 6 * 1024 * 1024,
    });
    await expect(cloudinaryUploadFromUrl(credentials, options, big)).rejects.toBeInstanceOf(
      CloudinaryRequestError,
    );
    await expect(
      cloudinaryUploadFromUrl(credentials, options, answer(200, { public_id: 'a' })),
    ).rejects.toThrow('unexpected answer');
  });
});
