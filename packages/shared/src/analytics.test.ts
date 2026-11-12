import { describe, expect, it } from 'vitest';
import { fillSeries, istDay, lastDays, rankMatches, sumSeries } from './analytics';

describe('analytics days', () => {
  it('uses the Indian calendar day', () => {
    expect(istDay(new Date('2026-11-13T18:29:00Z'))).toBe('2026-11-13');
    expect(istDay(new Date('2026-11-13T18:30:00Z'))).toBe('2026-11-14');
  });

  it('lists the last N days ending today and zero-fills a series', () => {
    const days = lastDays(3, new Date('2026-11-14T06:00:00Z'));
    expect(days).toEqual(['2026-11-12', '2026-11-13', '2026-11-14']);
    const series = fillSeries(days, [{ date: '2026-11-13', productViews: 4, enquiries: 1 }]);
    expect(series[0]).toEqual({
      date: '2026-11-12',
      productViews: 0,
      profileViews: 0,
      contactReveals: 0,
      enquiries: 0,
    });
    expect(sumSeries(series)).toEqual({
      productViews: 4,
      profileViews: 0,
      contactReveals: 0,
      enquiries: 1,
    });
  });
});

describe('rankMatches', () => {
  const seller = (companyId: string, over: Partial<Parameters<typeof rankMatches>[0][0]> = {}) => ({
    companyId,
    planTier: 0,
    paid: false,
    city: 'Kochi',
    state: 'Kerala',
    responseRate: null,
    ...over,
  });
  const lead = { id: 'lead1', city: 'Mumbai', state: 'Maharashtra' };

  it('ranks by plan, then city, then state, then response rate', () => {
    const ranked = rankMatches(
      [
        seller('free-mumbai-fast', { city: 'Mumbai', state: 'Maharashtra', responseRate: 95 }),
        seller('gold-far', { planTier: 2, paid: true }),
        seller('silver-mumbai', { planTier: 1, paid: true, city: 'mumbai ', state: 'Maharashtra' }),
        seller('silver-pune', { planTier: 1, paid: true, city: 'Pune', state: 'Maharashtra' }),
        seller('silver-far-fast', { planTier: 1, paid: true, responseRate: 90 }),
        seller('silver-far-slow', { planTier: 1, paid: true, responseRate: 10 }),
      ],
      lead,
    );
    expect(ranked.map((r) => r.companyId)).toEqual([
      'gold-far',
      'silver-mumbai',
      'silver-pune',
      'silver-far-fast',
      'silver-far-slow',
      'free-mumbai-fast',
    ]);
    expect(ranked[1]).toMatchObject({ rank: 2, cityMatch: true });
  });

  it('caps the list and breaks ties the same way every time for a lead', () => {
    const many = Array.from({ length: 80 }, (_, i) => seller(`s${i}`));
    const first = rankMatches(many, lead, 50);
    expect(first).toHaveLength(50);
    expect(rankMatches([...many].reverse(), lead, 50).map((r) => r.companyId)).toEqual(
      first.map((r) => r.companyId),
    );
  });
});
