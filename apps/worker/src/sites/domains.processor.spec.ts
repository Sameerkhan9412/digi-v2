import { type NotificationJob } from '@digimart/shared';
import { type NotificationDispatcher } from '../notifications/dispatcher';
import { type PrismaService } from '../prisma/prisma.service';
import { type RedisConnection } from '../redis/redis-connection';
import { type WorkerEnv } from '../config/env';
import { DomainsProcessor } from './domains.processor';

const NOW = new Date('2026-11-15T06:00:00Z');
const env = { SITES_ROOT_DOMAIN: 'digimart360.com', DOMAINS_CRON: '*/5 * * * *' } as WorkerEnv;

const pendingRow = (over: Record<string, unknown> = {}) => ({
  id: 'c1',
  ownerId: 'u1',
  subdomain: 'acme',
  customDomain: 'www.acme.in',
  domainToken: 'tok',
  ...over,
});

function setup(rows: ReturnType<typeof pendingRow>[], updateCount = 1) {
  const findMany = jest.fn((_args: unknown) => Promise.resolve(rows));
  const updateMany = jest.fn((_args: unknown) => Promise.resolve({ count: updateCount }));
  const del = jest.fn((..._keys: string[]) => Promise.resolve(1));
  const sent: NotificationJob[] = [];
  const processor = new DomainsProcessor(
    env,
    { client: { del } } as unknown as RedisConnection,
    { company: { findMany, updateMany } } as unknown as PrismaService,
    {
      dispatch: (job: NotificationJob) => {
        sent.push(job);
        return Promise.resolve({ delivered: [], skipped: [] });
      },
    } as unknown as NotificationDispatcher,
  );
  return { processor, findMany, updateMany, del, sent };
}

describe('DomainsProcessor.run', () => {
  it('only looks at unverified domains connected in the last 72 hours', async () => {
    const { processor, findMany } = setup([]);
    await processor.run(NOW);
    const args = findMany.mock.calls[0]![0] as { where: Record<string, unknown> };
    expect(args.where).toMatchObject({
      customDomain: { not: null },
      domainVerifiedAt: null,
      domainRequestedAt: { gte: new Date('2026-11-12T06:00:00Z') },
    });
  });

  it('verifies a domain, drops cached hosts and tells the seller', async () => {
    const { processor, updateMany, del, sent } = setup([pendingRow()]);
    const check = jest.fn().mockResolvedValue({ verified: true, routed: true, error: null });
    const report = await processor.run(NOW, check);

    expect(check).toHaveBeenCalledWith({
      domain: 'www.acme.in',
      token: 'tok',
      target: 'sites.digimart360.com',
    });
    expect(report).toEqual({ checked: 1, verified: 1, errors: 0 });
    expect(updateMany.mock.calls[0]![0]).toMatchObject({
      where: { id: 'c1', customDomain: 'www.acme.in', domainVerifiedAt: null },
      data: { domainVerifiedAt: NOW, domainError: null },
    });
    expect(del).toHaveBeenCalledWith(
      'site:host:v1:acme.digimart360.com',
      'site:host:v1:www.acme.in',
      'site:host:v1:acme.in',
    );
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      userId: 'u1',
      type: 'SYSTEM',
      title: 'www.acme.in is connected',
      link: '/seller/website',
    });
  });

  it('asks the seller to route traffic when only ownership is proven', async () => {
    const { processor, sent } = setup([pendingRow()]);
    await processor.run(
      NOW,
      jest.fn().mockResolvedValue({ verified: true, routed: false, error: null }),
    );
    expect(sent[0]!.body).toContain('sites.digimart360.com');
  });

  it('records why a check failed, without notifying', async () => {
    const { processor, updateMany, sent, del } = setup([pendingRow()]);
    const report = await processor.run(
      NOW,
      jest.fn().mockResolvedValue({ verified: false, routed: false, error: 'No TXT record yet.' }),
    );
    expect(report).toEqual({ checked: 1, verified: 0, errors: 0 });
    expect(updateMany.mock.calls[0]![0]).toMatchObject({
      data: { domainCheckedAt: NOW, domainError: 'No TXT record yet.' },
    });
    expect((updateMany.mock.calls[0]![0] as { data: object }).data).not.toHaveProperty(
      'domainVerifiedAt',
    );
    expect(sent).toHaveLength(0);
    expect(del).not.toHaveBeenCalled();
  });

  it('leaves a domain alone when the resolver itself fails, and carries on', async () => {
    const { processor, updateMany, sent } = setup([
      pendingRow(),
      pendingRow({ id: 'c2', customDomain: 'shop.beta.in', subdomain: 'beta' }),
    ]);
    const check = jest
      .fn()
      .mockRejectedValueOnce(new Error('resolver down'))
      .mockResolvedValueOnce({ verified: true, routed: true, error: null });
    const report = await processor.run(NOW, check);
    expect(report).toEqual({ checked: 2, verified: 1, errors: 1 });
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(1);
  });

  it('does not notify when the seller changed the domain mid-check', async () => {
    const { processor, sent, del } = setup([pendingRow()], 0);
    const report = await processor.run(
      NOW,
      jest.fn().mockResolvedValue({ verified: true, routed: true, error: null }),
    );
    expect(report.verified).toBe(0);
    expect(sent).toHaveLength(0);
    expect(del).not.toHaveBeenCalled();
  });
});
