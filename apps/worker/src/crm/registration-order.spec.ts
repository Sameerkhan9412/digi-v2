import { registrationsFirst } from './engine';

const e = (userId: string, type: string) => ({ userId, type });

describe('registrationsFirst', () => {
  it('puts each customer registration before their other events', () => {
    const batch = [e('a', 'EMAIL_VERIFIED'), e('a', 'LOGIN'), e('a', 'REGISTERED')];
    expect(registrationsFirst(batch).map((x) => x.type)).toEqual([
      'REGISTERED',
      'EMAIL_VERIFIED',
      'LOGIN',
    ]);
  });
  it('keeps customers in the order they first appear and leaves others alone', () => {
    const batch = [
      e('a', 'LOGIN'),
      e('b', 'EMAIL_VERIFIED'),
      e('a', 'REGISTERED'),
      e('c', 'PRODUCT_UPLOADED'),
      e('b', 'REGISTERED'),
    ];
    expect(registrationsFirst(batch).map((x) => `${x.userId}:${x.type}`)).toEqual([
      'a:REGISTERED',
      'a:LOGIN',
      'b:REGISTERED',
      'b:EMAIL_VERIFIED',
      'c:PRODUCT_UPLOADED',
    ]);
  });
  it('handles an empty batch and customers with no registration event', () => {
    expect(registrationsFirst([])).toEqual([]);
    expect(
      registrationsFirst([e('a', 'LOGIN'), e('a', 'PRODUCT_VIEWED')]).map((x) => x.type),
    ).toEqual(['LOGIN', 'PRODUCT_VIEWED']);
  });
});
