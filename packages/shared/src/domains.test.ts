import { describe, expect, it } from 'vitest';
import {
  connectDomainSchema,
  customDomainSchema,
  isApexDomain,
  verificationRecord,
} from './domains';

describe('customDomainSchema', () => {
  it.each([
    ['www.acme.in', 'www.acme.in'],
    ['  WWW.Acme.IN ', 'www.acme.in'],
    ['https://www.acme.in/products?x=1', 'www.acme.in'],
    ['shop.acme.co.in', 'shop.acme.co.in'],
  ])('accepts %s', (input, expected) => {
    expect(customDomainSchema.parse(input)).toBe(expected);
  });

  it.each(['', 'acme', '192.168.1.1', 'not a domain', '-acme.in', 'acme.123', 'a..b.in'])(
    'rejects %j',
    (input) => {
      expect(connectDomainSchema.safeParse({ domain: input }).success).toBe(false);
    },
  );
});

describe('isApexDomain', () => {
  it.each([
    ['acme.in', true],
    ['acme.co.in', true],
    ['www.acme.in', false],
    ['shop.acme.in', false],
    ['www.acme.co.in', false],
    ['store.acme.com', false],
  ])('%s -> %s', (domain, apex) => {
    expect(isApexDomain(domain)).toBe(apex);
  });
});

it('builds the TXT record', () => {
  expect(verificationRecord('www.acme.in', 'abc123')).toEqual({
    name: '_digimart-verify.www.acme.in',
    value: 'digimart-verify=abc123',
  });
});
