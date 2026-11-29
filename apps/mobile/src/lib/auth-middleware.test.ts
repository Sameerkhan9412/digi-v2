import { describe, expect, it, vi } from 'vitest';
import { createAuthMiddleware } from './auth-middleware';

/** Stands in for Expo's native response: not an instance of the global Response. */
class NativeResponse {
  status = 200;
  statusText = 'OK';
  headers = new Headers();
  constructor(
    status = 200,
    private readonly body = '{}',
  ) {
    this.status = status;
  }
  text() {
    return Promise.resolve(this.body);
  }
}

const call = (id = '1') => ({
  request: new Request('https://api.example/x', { method: 'POST', body: '{}' }),
  schemaPath: '/x',
  params: {},
  options: {} as never,
  id,
});

describe('createAuthMiddleware', () => {
  it('adds the token and returns nothing from onRequest (openapi-fetch rejects other values)', async () => {
    const mw = createAuthMiddleware({ accessToken: () => 't1', refresh: vi.fn() });
    const c = call();
    expect(await mw.onRequest?.(c)).toBeUndefined();
    expect(c.request.headers.get('authorization')).toBe('Bearer t1');
  });

  it('returns nothing from onResponse for a native response that is not a global Response', async () => {
    const mw = createAuthMiddleware({ accessToken: () => 't1', refresh: vi.fn() });
    const c = call();
    await mw.onRequest?.(c);
    const response = new NativeResponse(200) as unknown as Response;
    expect(await mw.onResponse?.({ ...c, response })).toBeUndefined();
  });

  it('refreshes once on 401 and retries with the new token, returning a real Response', async () => {
    let token = 'old';
    const refresh = vi.fn(() => {
      token = 'new';
      return Promise.resolve(true);
    });
    const seen: string[] = [];
    const fetchImpl = vi.fn((req: Request) => {
      seen.push(req.headers.get('authorization') ?? '');
      return Promise.resolve(new NativeResponse(200, '{"data":1}') as unknown as Response);
    });
    const mw = createAuthMiddleware({
      accessToken: () => token,
      refresh,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const c = call();
    await mw.onRequest?.(c);
    const result = await mw.onResponse?.({
      ...c,
      response: new NativeResponse(401) as unknown as Response,
    });
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(200);
    expect(await (result as Response).text()).toBe('{"data":1}');
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(['Bearer new']);
  });

  it('leaves the 401 alone when the refresh fails', async () => {
    const mw = createAuthMiddleware({
      accessToken: () => 't',
      refresh: () => Promise.resolve(false),
    });
    const c = call();
    await mw.onRequest?.(c);
    expect(
      await mw.onResponse?.({ ...c, response: new NativeResponse(401) as unknown as Response }),
    ).toBeUndefined();
  });
});
