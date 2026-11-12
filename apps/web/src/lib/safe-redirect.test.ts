import { describe, expect, it } from 'vitest';
import { decodeAccessToken, isFresh } from './auth/jwt';
import { describeUserAgent } from './auth/user-agent';
import { safeCallbackUrl } from './safe-redirect';

describe('safeCallbackUrl', () => {
  it.each(['/seller/onboarding', '/buyer?tab=quotes', '/product/cnc-lathe#reviews'])(
    'keeps %s',
    (url) => {
      expect(safeCallbackUrl(url)).toBe(url);
    },
  );

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
    '/login?callbackUrl=/x',
    '/api/auth/logout',
    '/ok\r\nSet-Cookie: x',
    '',
  ])('rejects %j', (url) => {
    expect(safeCallbackUrl(url)).toBe('/');
  });

  it('uses the first value of repeated params', () => {
    expect(safeCallbackUrl(['/a', '/b'])).toBe('/a');
  });
});

describe('decodeAccessToken', () => {
  const encode = (payload: object) =>
    `x.${btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.y`;

  it('reads claims without verifying', () => {
    const exp = Math.floor(Date.now() / 1000) + 600;
    expect(
      decodeAccessToken(encode({ sub: 'u1', role: 'SELLER', companyId: 'c1', exp })),
    ).toMatchObject({
      sub: 'u1',
      role: 'SELLER',
      companyId: 'c1',
    });
  });

  it('returns null for garbage', () => {
    expect(decodeAccessToken('nope')).toBeNull();
    expect(decodeAccessToken('a.b.c')).toBeNull();
  });

  it('treats tokens inside the leeway as stale', () => {
    const soon = { exp: Math.floor(Date.now() / 1000) + 10 };
    expect(isFresh(soon, 30)).toBe(false);
    expect(isFresh({ exp: soon.exp + 600 }, 30)).toBe(true);
  });
});

describe('describeUserAgent', () => {
  it('names common browsers and platforms', () => {
    expect(
      describeUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
      ),
    ).toBe('Chrome on Windows');
    expect(
      describeUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1',
      ),
    ).toBe('Safari on iPhone');
    expect(describeUserAgent(null)).toBe('Web browser');
  });
});
