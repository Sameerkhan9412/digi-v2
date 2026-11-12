import { LEAD_MATCH_RULES, type NotificationJob } from '@digimart/shared';
import { type NotificationDispatcher } from '../notifications/dispatcher';
import { type PrismaService } from '../prisma/prisma.service';
import { LeadMatcher } from './lead-matcher';

interface MatchRow {
  id: string;
  requirementId: string;
  companyId: string;
  rank: number;
  cityMatch: boolean;
  channel: 'INSTANT' | 'DIGEST';
  notifiedAt: Date | null;
  createdAt: Date;
}

const NOW = new Date('2026-11-14T06:00:00Z');

/** Just enough of Prisma for the matcher, backed by arrays. */
function fakePrisma(opts: {
  companies: { id: string; ownerId: string; city: string; state: string; planTier: number }[];
  paid: string[];
  sentToday?: Record<string, number>;
  matches?: MatchRow[];
}) {
  const matches: MatchRow[] = opts.matches ?? [];
  const lead = {
    id: 'lead1',
    title: 'Black pepper 500 Kg',
    status: 'OPEN',
    categoryId: 'spices',
    buyerId: 'buyer',
    city: 'Mumbai',
    state: 'Maharashtra',
    quantity: '500',
    unit: 'Kg',
    budget: null,
  };
  const owner = (companyId: string) =>
    opts.companies.find((c) => c.id === companyId)?.ownerId ?? `owner-${companyId}`;
  const prisma = {
    requirement: { findUnique: jest.fn().mockResolvedValue(lead) },
    company: {
      findMany: jest
        .fn()
        .mockResolvedValue(opts.companies.map((c) => ({ ...c, responseRate: null }))),
    },
    subscription: {
      findMany: jest.fn().mockResolvedValue(opts.paid.map((companyId) => ({ companyId }))),
    },
    leadMatch: {
      groupBy: jest.fn().mockResolvedValue(
        Object.entries(opts.sentToday ?? {}).map(([companyId, n]) => ({
          companyId,
          _count: { _all: n },
        })),
      ),
      createMany: jest.fn(
        ({ data }: { data: Omit<MatchRow, 'id' | 'notifiedAt' | 'createdAt'>[] }) => {
          let count = 0;
          for (const row of data) {
            if (
              matches.some(
                (m) => m.requirementId === row.requirementId && m.companyId === row.companyId,
              )
            )
              continue;
            matches.push({ ...row, id: `m-${row.companyId}`, notifiedAt: null, createdAt: NOW });
            count += 1;
          }
          return Promise.resolve({ count });
        },
      ),
      findMany: jest.fn(({ where }: { where: { channel: string; requirementId?: string } }) =>
        Promise.resolve(
          matches
            .filter((m) => m.channel === where.channel && m.notifiedAt === null)
            .filter((m) => !where.requirementId || m.requirementId === where.requirementId)
            .map((m) => ({
              ...m,
              company: {
                ownerId: owner(m.companyId),
                name: `Co ${m.companyId}`,
                status: 'APPROVED',
              },
              requirement: { ...lead },
            })),
        ),
      ),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id: string | { in: string[] }; notifiedAt?: null };
          data: { notifiedAt: Date };
        }) => {
          const ids = typeof where.id === 'string' ? [where.id] : where.id.in;
          let count = 0;
          for (const m of matches) {
            if (!ids.includes(m.id)) continue;
            if (where.notifiedAt === null && m.notifiedAt !== null) continue;
            m.notifiedAt = data.notifiedAt;
            count += 1;
          }
          return Promise.resolve({ count });
        },
      ),
      update: jest.fn(({ where, data }: { where: { id: string }; data: Partial<MatchRow> }) => {
        const row = matches.find((m) => m.id === where.id)!;
        Object.assign(row, data);
        return Promise.resolve(row);
      }),
    },
  };
  return { prisma, matches };
}

const seller = (id: string, planTier = 0, city = 'Kochi') => ({
  id,
  ownerId: `owner-${id}`,
  city,
  state: city === 'Mumbai' ? 'Maharashtra' : 'Kerala',
  planTier,
});

describe('LeadMatcher', () => {
  it('emails paid sellers at once and queues free sellers for the digest, ranked', async () => {
    const { prisma, matches } = fakePrisma({
      companies: [seller('free-mumbai', 0, 'Mumbai'), seller('gold', 2), seller('silver', 1)],
      paid: ['gold', 'silver'],
    });
    const dispatch = jest.fn<Promise<void>, [NotificationJob]>().mockResolvedValue(undefined);
    const matcher = new LeadMatcher(
      prisma as unknown as PrismaService,
      { dispatch } as unknown as NotificationDispatcher,
    );

    const report = await matcher.match('lead1', NOW);

    expect(report).toEqual({ matched: 3, instant: 2, digest: 1 });
    expect(matches.map((m) => [m.companyId, m.rank, m.channel])).toEqual([
      ['gold', 1, 'INSTANT'],
      ['silver', 2, 'INSTANT'],
      ['free-mumbai', 3, 'DIGEST'],
    ]);
    expect(dispatch.mock.calls.map(([job]) => job.userId)).toEqual(['owner-gold', 'owner-silver']);
    expect(dispatch.mock.calls[0]?.[0]).toMatchObject({
      type: 'BUY_LEAD_MATCH',
      link: '/buy-leads/lead1',
    });

    // A retry never emails anyone twice.
    dispatch.mockClear();
    expect(await matcher.match('lead1', NOW)).toEqual({ matched: 0, instant: 0, digest: 1 });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('sends paid sellers over the daily cap to the digest, and failed alerts too', async () => {
    const { prisma, matches } = fakePrisma({
      companies: [seller('busy', 2), seller('flaky', 1)],
      paid: ['busy', 'flaky'],
      sentToday: { busy: LEAD_MATCH_RULES.INSTANT_PER_SELLER_PER_DAY },
    });
    const dispatch = jest
      .fn<Promise<void>, [NotificationJob]>()
      .mockRejectedValue(new Error('SMTP down'));
    const matcher = new LeadMatcher(
      prisma as unknown as PrismaService,
      { dispatch } as unknown as NotificationDispatcher,
    );

    await matcher.match('lead1', NOW);

    expect(matches.map((m) => [m.companyId, m.channel, m.notifiedAt])).toEqual([
      ['busy', 'DIGEST', null],
      ['flaky', 'DIGEST', null],
    ]);
  });

  it('sends one digest per seller and settles every pending match', async () => {
    const { prisma, matches } = fakePrisma({ companies: [seller('free')], paid: [] });
    const dispatch = jest.fn<Promise<void>, [NotificationJob]>().mockResolvedValue(undefined);
    const matcher = new LeadMatcher(
      prisma as unknown as PrismaService,
      { dispatch } as unknown as NotificationDispatcher,
    );
    await matcher.match('lead1', NOW);
    expect(dispatch).not.toHaveBeenCalled();

    const report = await matcher.sendDigests(NOW);

    expect(report).toEqual({ companies: 1, leads: 1, sent: 1 });
    expect(dispatch.mock.calls[0]?.[0]).toMatchObject({
      userId: 'owner-free',
      title: '1 new buy lead for Co free',
    });
    expect(matches.every((m) => m.notifiedAt !== null)).toBe(true);
    expect((await matcher.sendDigests(NOW)).sent).toBe(0);
  });
});
