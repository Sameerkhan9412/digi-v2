import { describe, expect, it } from 'vitest';
import { enquiryErrors, isEmail, requirementErrors } from './validate';

describe('isEmail', () => {
  it('accepts normal addresses and rejects obvious mistakes', () => {
    expect(isEmail('a@b.in')).toBe(true);
    expect(isEmail(' someone@example.com ')).toBe(true);
    expect(isEmail('someone@')).toBe(false);
    expect(isEmail('someone@example')).toBe(false);
    expect(isEmail('some one@example.com')).toBe(false);
    expect(isEmail('')).toBe(false);
  });
});

describe('enquiryErrors', () => {
  it('names every missing field', () => {
    expect(enquiryErrors({ name: '', email: 'x', message: 'short' })).toEqual({
      name: 'Enter your name.',
      email: 'Enter a valid email address.',
      message: 'Tell the supplier what you need (at least 10 characters).',
    });
  });
  it('is empty for a good enquiry', () => {
    expect(
      enquiryErrors({ name: 'Asha', email: 'asha@example.com', message: 'Need 500 pieces' }),
    ).toEqual({});
  });
});

describe('requirementErrors', () => {
  it('needs a title, a name and an email', () => {
    expect(Object.keys(requirementErrors({ title: 'ab', name: ' ', email: '' }))).toEqual([
      'title',
      'name',
      'email',
    ]);
    expect(requirementErrors({ title: 'Door locks', name: 'A', email: 'a@b.in' })).toEqual({});
  });
});
