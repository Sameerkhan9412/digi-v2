import { describe, expect, it } from 'vitest';
import { enumParam, hrefWith, pageParam, textParam } from './list-params';

describe('list params', () => {
  it('reads text, enum and page parameters defensively', () => {
    const params = { q: ['  brass  ', 'x'], status: 'PENDING', bad: 'DROP TABLE', page: '7' };
    expect(textParam(params, 'q')).toBe('brass');
    expect(textParam({ q: '   ' }, 'q')).toBeUndefined();
    expect(enumParam(params, 'status', ['PENDING', 'OPEN'] as const)).toBe('PENDING');
    expect(enumParam(params, 'bad', ['PENDING'] as const)).toBeUndefined();
    expect(pageParam(params)).toBe(7);
    expect(pageParam({ page: '999' })).toBe(100);
    expect(pageParam({ page: 'abc' })).toBe(1);
  });

  it('builds links without empty values or page 1', () => {
    expect(hrefWith('/admin/users', { q: 'priya', role: undefined, page: 1 })).toBe(
      '/admin/users?q=priya',
    );
    expect(hrefWith('/admin/users', { blocked: true, page: 3 })).toBe(
      '/admin/users?blocked=true&page=3',
    );
    expect(hrefWith('/admin/users', {})).toBe('/admin/users');
  });
});
