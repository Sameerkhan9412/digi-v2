import { type ApiEnv } from '../config/env';
import { type EnquiriesService } from '../leads/enquiries.service';
import { type PrismaService } from '../prisma/prisma.service';
import { type RedisService } from '../redis/redis.service';
import { type ReviewsService } from '../reviews/reviews.service';
import { SitesService } from './sites.service';

const company = (over: Record<string, unknown> = {}) => ({
  id: 'c1',
  slug: 'acme-industries',
  name: 'Acme Industries',
  status: 'APPROVED',
  planTier: 2,
  siteStatus: 'PUBLISHED',
  subdomain: 'acme',
  customDomain: null,
  domainVerifiedAt: null,
  themeId: 'export-pro',
  themeVersion: 'v1',
  themeConfig: {},
  ...over,
});

function setup(row: ReturnType<typeof company> | null) {
  const store = new Map<string, string>();
  const findFirst = jest.fn().mockResolvedValue(row);
  const redis = {
    client: {
      get: jest.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
      set: jest.fn((key: string, value: string) => {
        store.set(key, value);
        return Promise.resolve('OK');
      }),
      del: jest.fn(() => Promise.resolve(1)),
    },
  };
  const service = new SitesService(
    { SITES_ROOT_DOMAIN: 'digimart360.com' } as ApiEnv,
    { company: { findFirst } } as unknown as PrismaService,
    redis as unknown as RedisService,
    {} as ReviewsService,
    {} as EnquiriesService,
  );
  return { service, findFirst, redis };
}

describe('SitesService.resolve', () => {
  it('resolves a subdomain, caches it and reports a live site', async () => {
    const { service, findFirst } = setup(company());
    const site = await service.resolve('ACME.digimart360.com:443');
    expect(site).toEqual({
      canonicalHost: 'acme.digimart360.com',
      state: 'LIVE',
      company: { id: 'c1', slug: 'acme-industries', name: 'Acme Industries' },
      template: 'export-pro',
      version: 'v1',
      poweredBy: true,
    });
    expect(findFirst.mock.calls[0][0].where).toEqual({ subdomain: 'acme' });
    await service.resolve('acme.digimart360.com');
    expect(findFirst).toHaveBeenCalledTimes(1);
  });

  it('only matches verified custom domains, including the www/bare twin', async () => {
    const verified = company({
      customDomain: 'www.acme.in',
      domainVerifiedAt: new Date(),
      planTier: 3,
    });
    const { service, findFirst } = setup(verified);
    const site = await service.resolve('acme.in');
    expect(findFirst.mock.calls[0][0].where).toEqual({
      customDomain: { in: ['acme.in', 'www.acme.in'] },
      domainVerifiedAt: { not: null },
    });
    expect(site).toMatchObject({ canonicalHost: 'www.acme.in', poweredBy: false });
  });

  it.each([
    [{ siteStatus: 'DRAFT' }, 'UNPUBLISHED'],
    [{ siteStatus: 'UNPUBLISHED' }, 'UNPUBLISHED'],
    [{ planTier: 0 }, 'PLAN_EXPIRED'],
    [{ status: 'SUSPENDED' }, 'SUSPENDED'],
  ])('reports %o as %s', async (over, state) => {
    const { service } = setup(company(over));
    expect((await service.resolve('acme.digimart360.com')).state).toBe(state);
  });

  it('caches misses and rejects junk hosts without a query', async () => {
    const { service, findFirst, redis } = setup(null);
    await expect(service.resolve('nobody.digimart360.com')).rejects.toMatchObject({
      code: 'SITE_NOT_FOUND',
    });
    expect(redis.client.set).toHaveBeenCalledWith(
      'site:host:v1:nobody.digimart360.com',
      'miss',
      'EX',
      60,
    );
    await expect(service.resolve('nobody.digimart360.com')).rejects.toMatchObject({
      code: 'SITE_NOT_FOUND',
    });
    await expect(service.resolve('not a host')).rejects.toMatchObject({ code: 'SITE_NOT_FOUND' });
    await expect(service.resolve('www.digimart360.com')).rejects.toMatchObject({
      code: 'SITE_NOT_FOUND',
    });
    expect(findFirst).toHaveBeenCalledTimes(2); // nobody (once) and www (custom-domain lookup)
  });
});
