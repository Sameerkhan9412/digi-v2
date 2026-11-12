import { ERROR_CODES } from '@digimart/shared';
import { cloudinarySignature } from '@digimart/shared/server';
import { AppException } from '../common/errors/app.exception';
import { loadApiEnv } from '../config/env';
import { testEnvSource } from '../testing/env.fixture';
import { MediaService } from './media.service';

const env = loadApiEnv({
  ...testEnvSource,
  CLOUDINARY_CLOUD_NAME: 'digimart',
  CLOUDINARY_API_KEY: 'key123',
  CLOUDINARY_API_SECRET: 'secret456',
});
const seller = { id: 'u1', role: 'SELLER' as const, companyId: 'c1' };
const buyer = { id: 'u2', role: 'BUYER' as const, companyId: null };

function setup(config = env) {
  const jobs = { enqueue: jest.fn().mockResolvedValue(undefined) };
  return { media: new MediaService(config, jobs), jobs };
}

async function codeOf(fn: () => unknown): Promise<string | undefined> {
  try {
    await fn();
    return undefined;
  } catch (error) {
    return (error as AppException).code;
  }
}

describe('MediaService', () => {
  it('signs uploads into the caller’s own folder', () => {
    const { media } = setup();
    const signed = media.sign(seller, 'product', Date.UTC(2026, 10, 9));
    expect(signed).toMatchObject({
      cloudName: 'digimart',
      apiKey: 'key123',
      folder: 'digimart360/development/companies/c1/products',
      allowedFormats: 'jpg,jpeg,png,webp',
      maxFileBytes: 5 * 1024 * 1024,
      uploadUrl: 'https://api.cloudinary.com/v1_1/digimart/image/upload',
    });
    expect(signed.signature).toBe(
      cloudinarySignature(
        {
          timestamp: signed.timestamp,
          folder: signed.folder,
          allowed_formats: signed.allowedFormats,
        },
        'secret456',
      ),
    );
    expect(JSON.stringify(signed)).not.toContain('secret456');
  });

  it('lets only admins upload site content, into a shared cms folder', async () => {
    const admin = { id: 'a1', role: 'ADMIN' as const, companyId: null };
    const { media } = setup();
    expect(media.sign(admin, 'cms', Date.UTC(2026, 10, 9)).folder).toBe(
      'digimart360/development/cms/2026-11',
    );
    expect(await codeOf(() => media.sign(seller, 'cms'))).toBe(ERROR_CODES.FORBIDDEN);
    // Permission is checked before availability.
    const unconfigured = setup(loadApiEnv(testEnvSource)).media;
    expect(await codeOf(() => unconfigured.sign(buyer, 'cms'))).toBe(ERROR_CODES.FORBIDDEN);

    const publicId = 'digimart360/development/cms/2026-11/banner';
    const url = `https://res.cloudinary.com/digimart/image/upload/v1/${publicId}.jpg`;
    expect(media.isCmsUpload({ url, publicId })).toBe(true);
    expect(
      media.isCmsUpload({
        url: 'https://res.cloudinary.com/digimart/image/upload/v1/digimart360/development/users/u2/avatar/a.jpg',
        publicId: 'digimart360/development/users/u2/avatar/a',
      }),
    ).toBe(false);
    expect(media.isCmsUpload({ url, publicId: `${publicId}-other` })).toBe(false);
  });

  it('puts attachments in the user folder and allows PDFs', () => {
    const signed = setup().media.sign(buyer, 'attachment');
    expect(signed.folder).toBe('digimart360/development/users/u2/attachments');
    expect(signed.allowedFormats).toContain('pdf');
    expect(signed.uploadUrl).toContain('/auto/upload');
  });

  it('requires a company for product and company images', async () => {
    expect(await codeOf(() => setup().media.sign(buyer, 'product'))).toBe(
      ERROR_CODES.COMPANY_REQUIRED,
    );
  });

  it('reports MEDIA_UNAVAILABLE without credentials', async () => {
    expect(
      await codeOf(() => setup(loadApiEnv({ ...testEnvSource })).media.sign(seller, 'avatar')),
    ).toBe(ERROR_CODES.MEDIA_UNAVAILABLE);
  });

  it('queues deletion only for assets in the caller’s folders', async () => {
    const { media, jobs } = setup();
    await media.remove(seller, 'digimart360/development/companies/c1/products/abc');
    expect(jobs.enqueue).toHaveBeenCalledWith('media', 'media.delete', {
      publicId: 'digimart360/development/companies/c1/products/abc',
      resourceType: 'image',
    });
    for (const foreign of [
      'digimart360/development/companies/c2/products/abc',
      'digimart360/development/users/u9/avatar/x',
      'digimart360/development/companies/c1/../c2/x',
    ]) {
      expect(await codeOf(() => media.remove(seller, foreign))).toBe(ERROR_CODES.MEDIA_FORBIDDEN);
    }
  });

  it('recognises the caller’s uploads by cloud and folder', () => {
    const { media } = setup();
    const own = {
      url: 'https://res.cloudinary.com/digimart/image/upload/v1/digimart360/development/users/u2/attachments/x.jpg',
      publicId: 'digimart360/development/users/u2/attachments/x',
    };
    expect(media.isOwnedUpload(buyer, own)).toBe(true);
    expect(
      media.isOwnedUpload(buyer, {
        ...own,
        url: own.url.replace('/digimart/', '/other/'),
      }),
    ).toBe(false);
    // Someone else's asset URL with a borrowed public id from my folder.
    expect(
      media.isOwnedUpload(buyer, {
        ...own,
        url: 'https://res.cloudinary.com/digimart/image/upload/v1/digimart360/development/companies/c9/products/p.jpg',
      }),
    ).toBe(false);
    expect(media.isOwnedUpload(seller, own)).toBe(false);
  });

  it('extracts public ids from delivery URLs', () => {
    const { media } = setup();
    const id = 'digimart360/development/companies/c1/products/abc';
    const base = 'https://res.cloudinary.com/digimart';
    expect(media.publicIdFromUrl(`${base}/image/upload/v1712345678/${id}.webp`)).toBe(id);
    expect(media.publicIdFromUrl(`${base}/image/upload/c_fill,w_200,h_200/v1/${id}.jpg`)).toBe(id);
    expect(media.publicIdFromUrl(`${base}/image/upload/${id}.png`)).toBe(id);
    expect(media.publicIdFromUrl(`${base}/raw/upload/v2/${id}.pdf`)).toBe(`${id}.pdf`);
    expect(media.publicIdFromUrl('https://images.example.com/a.jpg')).toBeNull();
  });

  it('queues cleanup only for assets in this environment’s folders', async () => {
    const { media, jobs } = setup();
    const id = 'digimart360/development/companies/c1/products/abc';
    await media.cleanup([
      id,
      id,
      null,
      'sample',
      'digimart360/production/companies/c1/x',
      undefined,
    ]);
    expect(jobs.enqueue).toHaveBeenCalledTimes(1);
    expect(jobs.enqueue).toHaveBeenCalledWith('media', 'media.delete', {
      publicId: id,
      resourceType: 'image',
    });
    jobs.enqueue.mockRejectedValueOnce(new Error('redis down'));
    await expect(media.cleanup([id])).resolves.toBeUndefined();
  });
});
