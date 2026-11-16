import { UnrecoverableError } from 'bullmq';
import { loadWorkerEnv } from '../config/env';
import { MediaProcessor } from '../media/media.processor';
import { type ProductImageImporter } from '../media/product-images';
import { type RedisConnection } from '../redis/redis-connection';
import { digestNotification, instantNotification, type MatchedLead } from './digest';

const lead = (id: string, extra: Partial<MatchedLead> = {}): MatchedLead => ({
  id,
  title: `Lead ${id}`,
  city: 'Mumbai',
  quantity: '500',
  unit: 'Kg',
  budget: 125000,
  ...extra,
});

describe('lead match emails', () => {
  it('sends an instant alert linking to the lead', () => {
    expect(instantNotification('o1', lead('1'))).toMatchObject({
      userId: 'o1',
      type: 'BUY_LEAD_MATCH',
      title: 'New buy lead: Lead 1',
      link: '/buy-leads/1',
      details: [['Requirement', '500 Kg · Mumbai · ₹1,25,000']],
    });
  });

  it('collects digest leads into one email, capped at 10', () => {
    const many = Array.from({ length: 13 }, (_, i) => lead(String(i)));
    const job = digestNotification({ ownerId: 'o1', name: 'Kerala Spice Traders' }, many);
    expect(job.title).toBe('13 new buy leads for Kerala Spice Traders');
    expect(job.details).toHaveLength(10);
    expect(job.body).toContain('3 more');
    const one = digestNotification({ ownerId: 'o1', name: 'Kerala' }, [
      lead('1', { budget: null, quantity: null, city: null }),
    ]);
    expect(one.title).toBe('1 new buy lead for Kerala');
    expect(one.details?.[0]).toEqual(['Lead 1', 'Details in your dashboard']);
  });
});

describe('MediaProcessor.handle', () => {
  const env = (withCloudinary: boolean) =>
    loadWorkerEnv({
      REDIS_URL: 'redis://localhost:6379',
      SMTP_URL: 'smtp://localhost:1025',
      DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
      ...(withCloudinary
        ? { CLOUDINARY_CLOUD_NAME: 'demo', CLOUDINARY_API_KEY: 'k', CLOUDINARY_API_SECRET: 's' }
        : {}),
    });
  const redis = {} as RedisConnection;
  const images = {} as ProductImageImporter;

  it('deletes via Cloudinary and treats "not found" as done', async () => {
    const processor = new MediaProcessor(env(true), redis, images);
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ result: 'not found' }), { status: 200 }));
    await expect(
      processor.handle(
        { name: 'media.delete', data: { publicId: 'a/b', resourceType: 'image' } },
        fetchImpl,
      ),
    ).resolves.toBe('not found');
  });

  it('fails without retry when misconfigured or malformed', async () => {
    await expect(
      new MediaProcessor(env(false), redis, images).handle({
        name: 'media.delete',
        data: { publicId: 'a' },
      }),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    await expect(
      new MediaProcessor(env(true), redis, images).handle({ name: 'media.delete', data: {} }),
    ).rejects.toBeInstanceOf(UnrecoverableError);
  });
});
