import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { Injectable } from '@nestjs/common';

const KEY_LENGTH = 64;
/** OWASP-recommended scrypt cost: N=2^15, r=8, p=1 (needs ~32 MiB per hash). */
const COST = { N: 32_768, r: 8, p: 1 } as const;
const MAX_MEMORY = 128 * 1024 * 1024;

function derive(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

/**
 * Password hashing with Node's built-in scrypt (no extra dependency).
 * Stored format: `scrypt$N$r$p$saltB64$hashB64`, so the cost can be raised later and old
 * hashes still verify.
 */
@Injectable()
export class PasswordService {
  /** A real hash of a random value, verified against when the email is unknown (equal timing). */
  private decoy: Promise<string> | null = null;

  async hash(password: string): Promise<string> {
    const salt = randomBytes(16);
    const key = await derive(password, salt, { ...COST, maxmem: MAX_MEMORY });
    return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), key.toString('base64')].join(
      '$',
    );
  }

  async verify(password: string, stored: string): Promise<boolean> {
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, n, r, p, saltB64, hashB64] = parts as [string, string, string, string, string, string];
    const expected = Buffer.from(hashB64, 'base64');
    const key = await derive(password, Buffer.from(saltB64, 'base64'), {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: MAX_MEMORY,
    });
    return key.length === expected.length && timingSafeEqual(key, expected);
  }

  /** Burn the same CPU as a real check so response time does not reveal which emails exist. */
  async verifyDecoy(password: string): Promise<void> {
    this.decoy ??= this.hash(randomBytes(12).toString('hex'));
    await this.verify(password, await this.decoy);
  }
}
