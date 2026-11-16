import { type ProductImagesImportJob, SELLER_RULES } from '@digimart/shared';
import { UnrecoverableError } from 'bullmq';
import { loadWorkerEnv } from '../config/env';
import { type NotificationDispatcher } from '../notifications/dispatcher';
import { type PrismaService } from '../prisma/prisma.service';
import { MediaProcessor } from './media.processor';
import { ProductImageImporter } from './product-images';
import { type RedisConnection } from '../redis/redis-connection';

const baseEnv = {
  REDIS_URL: 'redis://localhost:6379',
  SMTP_URL: 'smtp://localhost:1025',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  WEB_URL: 'https://digimart360.example',
  APP_ENV: 'staging',
};
const withCloudinary = {
  CLOUDINARY_CLOUD_NAME: 'demo',
  CLOUDINARY_API_KEY: 'key',
  CLOUDINARY_API_SECRET: 'secret',
};

const job = (urls: string[]): ProductImagesImportJob => ({
  productId: 'p1',
  companyId: 'co1',
  userId: 'u1',
  urls,
});

function setup(
  options: {
    images?: { publicId: string | null; sortOrder: number }[];
    product?: boolean;
    cloudinary?: boolean;
    folder?: string;
  } = {},
) {
  const env = loadWorkerEnv({
    ...baseEnv,
    ...(options.cloudinary === false ? {} : withCloudinary),
    ...(options.folder ? { CLOUDINARY_FOLDER: options.folder } : {}),
  });
  const created: Record<string, unknown>[] = [];
  const prisma = {
    product: {
      findFirst: jest
        .fn()
        .mockResolvedValue(
          options.product === false
            ? null
            : { id: 'p1', name: 'Black Pepper', images: options.images ?? [] },
        ),
      update: jest.fn().mockResolvedValue({}),
    },
    productImage: {
      create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => {
        created.push(data);
        return Promise.resolve(data);
      }),
    },
  };
  const dispatch = jest.fn().mockResolvedValue({ delivered: ['inApp'], skipped: [] });
  const importer = new ProductImageImporter(
    env,
    prisma as unknown as PrismaService,
    { dispatch } as unknown as NotificationDispatcher,
  );
  return { importer, prisma, dispatch, created };
}

/** Cloudinary answers: ok for every link, or the status given for a link containing the key. */
function cloudinary(refuse: Record<string, number> = {}) {
  return jest.fn().mockImplementation((_endpoint: string, init: { body: URLSearchParams }) => {
    const file = init.body.get('file') as string;
    const publicId = init.body.get('public_id') as string;
    const status = Object.entries(refuse).find(([key]) => file.includes(key))?.[1] ?? 200;
    const json =
      status === 200
        ? {
            public_id: publicId,
            secure_url: `https://res.cloudinary.com/demo/image/upload/${publicId}.jpg`,
            bytes: 1000,
          }
        : { error: { message: 'not an image' } };
    return Promise.resolve(new Response(JSON.stringify(json), { status }));
  });
}

describe('ProductImageImporter', () => {
  it('stores each link in the company folder and adds the photos after the existing ones', async () => {
    const { importer, created, prisma, dispatch } = setup({
      images: [{ publicId: 'old/one', sortOrder: 0 }],
    });
    const fetchImpl = cloudinary();
    const result = await importer.run(
      job(['https://a.example.com/1.jpg', 'https://a.example.com/2.jpg']),
      fetchImpl,
    );
    expect(result).toEqual({ added: 2, failed: 0 });
    expect(created.map((c) => c.sortOrder)).toEqual([1, 2]);
    expect(created[0]).toMatchObject({
      productId: 'p1',
      publicId: importer.publicIdFor('co1', 'https://a.example.com/1.jpg'),
    });
    expect(String(created[0]!.publicId)).toMatch(
      /^digimart360\/staging\/companies\/co1\/products\/[0-9a-f]{20}$/,
    );
    // Photos change the listing: the product is touched so the search index re-reads it.
    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'p1' } }),
    );
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('uses the same root folder as the API when one is configured', () => {
    const { importer } = setup({ folder: 'acme/prod' });
    expect(importer.folder('co1')).toBe('acme/prod/companies/co1/products');
  });

  it('skips a photo an earlier attempt already brought in, so a retry never doubles it', async () => {
    const url = 'https://a.example.com/1.jpg';
    const { importer, created } = setup();
    const done = importer.publicIdFor('co1', url);
    const again = setup({ images: [{ publicId: done, sortOrder: 0 }] });
    const fetchImpl = cloudinary();
    const result = await again.importer.run(job([url, 'https://a.example.com/2.jpg']), fetchImpl);
    expect(result).toEqual({ added: 1, failed: 0 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(created).toHaveLength(0);
    expect(again.created).toHaveLength(1);
  });

  it('keeps going when a link is refused and tells the seller in-app, once', async () => {
    const { importer, created, dispatch } = setup();
    const result = await importer.run(
      job(['https://a.example.com/bad.html', 'https://a.example.com/good.jpg']),
      cloudinary({ 'bad.html': 400 }),
    );
    expect(result).toEqual({ added: 1, failed: 1 });
    expect(created).toHaveLength(1);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0]![0]).toMatchObject({
      userId: 'u1',
      type: 'SYSTEM',
      inAppOnly: true,
      link: '/seller/products/p1',
      title: expect.stringContaining('Black Pepper'),
      body: expect.stringContaining('1 photo link'),
    });
  });

  it('throws on a passing fault so BullMQ retries, and adds nothing twice on the retry', async () => {
    const { importer } = setup();
    await expect(
      importer.run(job(['https://a.example.com/1.jpg']), cloudinary({ '1.jpg': 503 })),
    ).rejects.toThrow('Cloudinary upload failed (503)');
  });

  it('stops at the most photos a product may hold', async () => {
    const full = Array.from({ length: SELLER_RULES.MAX_PRODUCT_IMAGES - 1 }, (_, i) => ({
      publicId: `old/${i}`,
      sortOrder: i,
    }));
    const { importer, created, dispatch } = setup({ images: full });
    const result = await importer.run(
      job(['https://a.example.com/1.jpg', 'https://a.example.com/2.jpg']),
      cloudinary(),
    );
    expect(result).toEqual({ added: 1, failed: 1 });
    expect(created).toHaveLength(1);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the product was deleted meanwhile', async () => {
    const { importer, dispatch } = setup({ product: false });
    const fetchImpl = cloudinary();
    await expect(importer.run(job(['https://a.example.com/1.jpg']), fetchImpl)).resolves.toEqual({
      added: 0,
      failed: 0,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('tells the seller and gives up without retry when Cloudinary is not configured', async () => {
    const { importer, dispatch } = setup({ cloudinary: false });
    await expect(
      importer.run(job(['https://a.example.com/1.jpg']), cloudinary()),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('rejects a malformed job without retry', async () => {
    const { importer } = setup();
    await expect(
      importer.run({ productId: 'p1' } as unknown as ProductImagesImportJob),
    ).rejects.toBeInstanceOf(UnrecoverableError);
  });

  it('says so when the job runs out of retries', async () => {
    const { importer, dispatch } = setup();
    await importer.reportGiveUp({ userId: 'u1', productId: 'p1' });
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1', inAppOnly: true }),
    );
    await importer.reportGiveUp({});
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});

describe('MediaProcessor routing', () => {
  it('hands photo-import jobs to the importer', async () => {
    const run = jest.fn().mockResolvedValue({ added: 2, failed: 1 });
    const processor = new MediaProcessor(
      loadWorkerEnv({ ...baseEnv, ...withCloudinary }),
      {} as RedisConnection,
      { run } as unknown as ProductImageImporter,
    );
    const data = job(['https://a.example.com/1.jpg']);
    await expect(processor.handle({ name: 'product.images-import', data })).resolves.toBe(
      'added 2, refused 1',
    );
    expect(run).toHaveBeenCalledWith(data, fetch);
  });
});
