import { describe, expect, it, vi } from 'vitest';
import { MeiliClient, MeiliError } from './meili';

function client(respond: (url: string, init: RequestInit) => { status?: number; body?: unknown }) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchFn = vi.fn((url: string, init?: RequestInit) => {
    calls.push({ url, init: init ?? {} });
    const { status = 200, body = {} } = respond(url, init ?? {});
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  }) as unknown as typeof fetch;
  return {
    meili: new MeiliClient({ host: 'http://meili:7700/', apiKey: 'key', fetch: fetchFn }),
    calls,
  };
}

describe('MeiliClient', () => {
  it('sends the key and the search body', async () => {
    const { meili, calls } = client(() => ({
      body: { hits: [{ id: 'a' }], estimatedTotalHits: 1 },
    }));
    const result = await meili.search('products', { q: 'saree', limit: 5 });
    expect(result.hits).toEqual([{ id: 'a' }]);
    expect(calls[0]?.url).toBe('http://meili:7700/indexes/products/search');
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe('Bearer key');
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({ q: 'saree', limit: 5 });
  });

  it('returns multi-search results in query order', async () => {
    const { meili } = client(() => ({
      body: { results: [{ hits: [] }, { hits: [{ id: 'x' }] }] },
    }));
    const results = await meili.multiSearch([{ indexUid: 'a' }, { indexUid: 'b' }]);
    expect(results[1]?.hits).toEqual([{ id: 'x' }]);
  });

  it('raises a MeiliError carrying the status and code', async () => {
    const { meili } = client(() => ({
      status: 400,
      body: { code: 'invalid_search_filter', message: 'bad filter' },
    }));
    await expect(meili.search('products', {})).rejects.toMatchObject({
      name: 'MeiliError',
      status: 400,
      code: 'invalid_search_filter',
    });
    await expect(meili.search('products', {})).rejects.toBeInstanceOf(MeiliError);
  });

  it('reports health without throwing', async () => {
    expect(await client(() => ({ body: { status: 'available' } })).meili.health()).toBe(true);
    expect(await client(() => ({ status: 503, body: {} })).meili.health()).toBe(false);
  });

  it('creates the index, tolerating one that exists, then applies settings', async () => {
    const { meili, calls } = client((url) =>
      url.endsWith('/indexes') ? { status: 409, body: { code: 'index_already_exists' } } : {},
    );
    await meili.ensureIndex('products', { pagination: { maxTotalHits: 5 } });
    expect(calls.map((c) => `${c.init.method} ${c.url.replace('http://meili:7700', '')}`)).toEqual([
      'POST /indexes',
      'PATCH /indexes/products/settings',
    ]);
  });

  it('lists the ids in an index page by page', async () => {
    const { meili, calls } = client(() => ({
      body: { results: [{ id: 'a' }, { id: 'b' }], total: 9 },
    }));
    expect(await meili.documentIds('products', 4, 2)).toEqual({ ids: ['a', 'b'], total: 9 });
    expect(calls[0]?.url).toContain('fields=id&offset=4&limit=2');
  });
});
