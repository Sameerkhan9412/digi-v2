import { JwtService } from '@nestjs/jwt';
import { ERROR_CODES } from '@digimart/shared';
import { AppException } from '../common/errors/app.exception';
import { loadApiEnv } from '../config/env';
import { type PrismaService } from '../prisma/prisma.service';
import { testEnvSource } from '../testing/env.fixture';
import { FakePrisma } from '../testing/fake-prisma';
import { type DeviceInfo } from './auth.types';
import { TokenService } from './token.service';

const env = loadApiEnv({ ...testEnvSource });
const device: DeviceInfo = {
  ip: '203.0.113.7',
  userAgent: 'jest',
  deviceName: 'Test',
  platform: 'WEB',
};

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return error instanceof AppException ? error.code : String(error);
  }
}

describe('TokenService', () => {
  let prisma: FakePrisma;
  let tokens: TokenService;

  beforeEach(() => {
    prisma = new FakePrisma();
    tokens = new TokenService(env, new JwtService({}), prisma as unknown as PrismaService);
  });

  describe('access tokens', () => {
    it('round-trips sub, role and companyId', () => {
      const { token, expiresAt } = tokens.signAccessToken({
        id: 'u1',
        role: 'SELLER',
        companyId: 'c1',
      });
      expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 14 * 60 * 1000);
      expect(tokens.verifyAccessToken(token)).toEqual({
        id: 'u1',
        role: 'SELLER',
        companyId: 'c1',
      });
    });

    it('rejects tampered and foreign tokens', () => {
      const { token } = tokens.signAccessToken({ id: 'u1', role: 'BUYER', companyId: null });
      const tampered = `${token.slice(0, -2)}xx`;
      expect(() => tokens.verifyAccessToken(tampered)).toThrow(AppException);
      const foreign = new JwtService({}).sign(
        { sub: 'u1', role: 'ADMIN' },
        { secret: 'x'.repeat(40) },
      );
      try {
        tokens.verifyAccessToken(foreign);
      } catch (error) {
        expect((error as AppException).code).toBe(ERROR_CODES.ACCESS_TOKEN_INVALID);
      }
    });

    it('reports expiry with ACCESS_TOKEN_EXPIRED', () => {
      const expired = new JwtService({}).sign(
        { sub: 'u1', role: 'BUYER', companyId: null, exp: Math.floor(Date.now() / 1000) - 10 },
        { secret: env.JWT_ACCESS_SECRET, issuer: env.JWT_ISSUER, audience: 'digimart360-api' },
      );
      expect.assertions(1);
      try {
        tokens.verifyAccessToken(expired);
      } catch (error) {
        expect((error as AppException).code).toBe(ERROR_CODES.ACCESS_TOKEN_EXPIRED);
      }
    });
  });

  describe('refresh tokens', () => {
    it('stores only a hash and rotates within the same family', async () => {
      const first = await tokens.issueRefreshToken('u1', device);
      expect(prisma.refreshToken.rows[0]?.tokenHash).not.toBe(first.token);

      const second = await tokens.rotateRefreshToken(first.token, device);
      expect(second.userId).toBe('u1');
      expect(second.token).not.toBe(first.token);

      const [old, current] = prisma.refreshToken.rows;
      expect(old?.revokedReason).toBe('rotated');
      expect(old?.replacedById).toBe(current?.id);
      expect(current?.familyId).toBe(old?.familyId);
    });

    it('treats a just-rotated token as a race, not theft', async () => {
      const first = await tokens.issueRefreshToken('u1', device);
      const second = await tokens.rotateRefreshToken(first.token, device);
      expect(await codeOf(tokens.rotateRefreshToken(first.token, device))).toBe(
        ERROR_CODES.REFRESH_TOKEN_ALREADY_ROTATED,
      );
      // The newest token still works.
      await expect(tokens.rotateRefreshToken(second.token, device)).resolves.toBeDefined();
    });

    it('revokes the whole family when an old token is reused after the grace window', async () => {
      const first = await tokens.issueRefreshToken('u1', device);
      const second = await tokens.rotateRefreshToken(first.token, device);
      const old = prisma.refreshToken.rows[0];
      if (old) old.revokedAt = new Date(Date.now() - 60_000);

      expect(await codeOf(tokens.rotateRefreshToken(first.token, device))).toBe(
        ERROR_CODES.REFRESH_TOKEN_REUSED,
      );
      expect(await codeOf(tokens.rotateRefreshToken(second.token, device))).toBe(
        ERROR_CODES.REFRESH_TOKEN_INVALID,
      );
    });

    it('rejects unknown, expired and logged-out tokens', async () => {
      expect(await codeOf(tokens.rotateRefreshToken('nope'.repeat(10), device))).toBe(
        ERROR_CODES.REFRESH_TOKEN_INVALID,
      );

      const expired = await tokens.issueRefreshToken('u1', device);
      const row = prisma.refreshToken.rows[0];
      if (row) row.expiresAt = new Date(Date.now() - 1000);
      expect(await codeOf(tokens.rotateRefreshToken(expired.token, device))).toBe(
        ERROR_CODES.REFRESH_TOKEN_INVALID,
      );

      const live = await tokens.issueRefreshToken('u2', device);
      await tokens.revokeFamilyOfToken(live.token);
      expect(await codeOf(tokens.rotateRefreshToken(live.token, device))).toBe(
        ERROR_CODES.REFRESH_TOKEN_INVALID,
      );
    });

    it('blocks refresh for blocked users and revokes their session', async () => {
      const issued = await tokens.issueRefreshToken('u1', device);
      prisma.blockedUsers.add('u1');
      expect(await codeOf(tokens.rotateRefreshToken(issued.token, device))).toBe(
        ERROR_CODES.ACCOUNT_BLOCKED,
      );
      expect(prisma.refreshToken.rows[0]?.revokedReason).toBe('user-blocked');
    });

    it('logout-all revokes every session of the user only', async () => {
      await tokens.issueRefreshToken('u1', device);
      await tokens.issueRefreshToken('u1', { ...device, platform: 'ANDROID' });
      const other = await tokens.issueRefreshToken('u2', device);
      expect(await tokens.revokeAllForUser('u1', 'logout-all')).toBe(2);
      await expect(tokens.rotateRefreshToken(other.token, device)).resolves.toBeDefined();
    });
  });
});
