import { describe, expect, it } from 'vitest';
import { relativeName } from './domain';

describe('relativeName', () => {
  it.each([
    ['www.acme.in', undefined, 'www'],
    ['www.acme.in', '_digimart-verify', '_digimart-verify.www'],
    ['acme.in', undefined, '@'],
    ['acme.in', '_digimart-verify', '_digimart-verify'],
    ['shop.acme.co.in', undefined, 'shop'],
    ['acme.co.in', '_digimart-verify', '_digimart-verify'],
    ['a.b.acme.com', undefined, 'a.b'],
    ['a.b.acme.com', '_digimart-verify', '_digimart-verify.a.b'],
  ])('%s with %s -> %s', (domain, prefix, expected) => {
    expect(relativeName(domain, prefix)).toBe(expected);
  });
});
