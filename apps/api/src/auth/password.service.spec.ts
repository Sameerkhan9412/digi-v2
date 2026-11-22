import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('verifies the right password and rejects a wrong one', async () => {
    const stored = await service.hash('Spice-Route-42');
    expect(stored.startsWith('scrypt$')).toBe(true);
    expect(await service.verify('Spice-Route-42', stored)).toBe(true);
    expect(await service.verify('spice-route-42', stored)).toBe(false);
  });

  it('salts every hash', async () => {
    const [a, b] = await Promise.all([service.hash('Same-pass-1'), service.hash('Same-pass-1')]);
    expect(a).not.toBe(b);
  });

  it('never throws on a malformed stored value', async () => {
    expect(await service.verify('x', 'not-a-hash')).toBe(false);
    expect(await service.verify('x', 'bcrypt$1$2$3$4$5')).toBe(false);
  });

  it('treats equivalent unicode forms as the same password', async () => {
    const stored = await service.hash('caf\u00e9-Pass1');
    expect(await service.verify('cafe\u0301-Pass1', stored)).toBe(true);
  });
});
