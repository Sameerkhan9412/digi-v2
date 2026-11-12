import { describe, expect, it } from 'vitest';
import { sampleRate, scrubErrorEvent } from './observability';

describe('scrubErrorEvent', () => {
  it('drops credentials, bodies and IP addresses but keeps useful context', () => {
    const event = scrubErrorEvent({
      request: {
        url: 'https://api.example/api/v1/enquiries',
        method: 'POST',
        headers: {
          Authorization: 'Bearer secret',
          cookie: 'dm_at=x',
          'user-agent': 'Mozilla',
          'x-request-id': 'r1',
        },
        cookies: { dm_at: 'x' },
        data: '{"phone":"+919999999999"}',
        query_string: 'email=a@b.c',
      },
      user: { id: 'u1', ip_address: '1.2.3.4' },
    });
    expect(event.request.headers).toEqual({ 'user-agent': 'Mozilla', 'x-request-id': 'r1' });
    expect(event.request).not.toHaveProperty('cookies');
    expect(event.request).not.toHaveProperty('data');
    expect(event.request).not.toHaveProperty('query_string');
    expect(event.user).toEqual({ id: 'u1' });
  });

  it('parses sample rates defensively', () => {
    expect(sampleRate('0.25')).toBe(0.25);
    expect(sampleRate('5')).toBe(1);
    expect(sampleRate('abc')).toBe(0.1);
    expect(sampleRate(undefined, 0)).toBe(0);
    expect(sampleRate('')).toBe(0.1);
  });
});
