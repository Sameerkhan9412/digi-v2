import { createHash, randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { JwtService, TokenExpiredError } from '@nestjs/jwt';
import { type AccessTokenClaims, AUTH_RULES, ERROR_CODES, USER_ROLES } from '@digimart/shared';
import { AppException } from '../common/errors/app.exception';
import { type ApiEnv, ENV } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { type AuthUser, type DeviceInfo } from './auth.types';

const AUDIENCE = 'digimart360-api';

export interface IssuedToken {
  token: string;
  expiresAt: Date;
}

export interface RotatedRefreshToken extends IssuedToken {
  userId: string;
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Access tokens: short-lived HS256 JWTs (sub, role, companyId).
 * Refresh tokens: 256-bit opaque strings, stored hashed, one family per device sign-in,
 * rotated on every use with reuse detection (ADR-0004).
 */
@Injectable()
export class TokenService {
  private readonly logger = new Logger(TokenService.name);

  constructor(
    @Inject(ENV) private readonly env: ApiEnv,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  /* ───────────── access tokens ───────────── */

  signAccessToken(user: AuthUser): IssuedToken {
    const claims: AccessTokenClaims = { sub: user.id, role: user.role, companyId: user.companyId };
    const token = this.jwt.sign(claims, {
      secret: this.env.JWT_ACCESS_SECRET,
      expiresIn: this.env.ACCESS_TOKEN_TTL_SECONDS,
      issuer: this.env.JWT_ISSUER,
      audience: AUDIENCE,
      algorithm: 'HS256',
    });
    return { token, expiresAt: new Date(Date.now() + this.env.ACCESS_TOKEN_TTL_SECONDS * 1000) };
  }

  verifyAccessToken(token: string): AuthUser {
    let claims: AccessTokenClaims;
    try {
      claims = this.jwt.verify<AccessTokenClaims & object>(token, {
        secret: this.env.JWT_ACCESS_SECRET,
        issuer: this.env.JWT_ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
      });
    } catch (error) {
      if (error instanceof TokenExpiredError) {
        throw new AppException(
          ERROR_CODES.ACCESS_TOKEN_EXPIRED,
          'Your session has expired. Refresh the access token.',
          HttpStatus.UNAUTHORIZED,
        );
      }
      throw new AppException(
        ERROR_CODES.ACCESS_TOKEN_INVALID,
        'Invalid access token.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (typeof claims.sub !== 'string' || !USER_ROLES.includes(claims.role)) {
      throw new AppException(
        ERROR_CODES.ACCESS_TOKEN_INVALID,
        'Invalid access token.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    return { id: claims.sub, role: claims.role, companyId: claims.companyId ?? null };
  }

  /* ───────────── refresh tokens ───────────── */

  private refreshExpiry(): Date {
    return new Date(Date.now() + this.env.REFRESH_TOKEN_TTL_DAYS * 24 * 3600 * 1000);
  }

  /** Starts a new token family (one per device sign-in). */
  async issueRefreshToken(userId: string, device: DeviceInfo): Promise<IssuedToken> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = this.refreshExpiry();
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: hashRefreshToken(token),
        familyId: randomBytes(16).toString('hex'),
        deviceName: device.deviceName,
        platform: device.platform,
        ip: device.ip,
        userAgent: device.userAgent,
        expiresAt,
      },
    });
    return { token, expiresAt };
  }

  /**
   * Exchanges a refresh token for a new one in the same family.
   * - unknown / expired / logged-out → REFRESH_TOKEN_INVALID
   * - rotated within the grace window (parallel tabs, retries) → REFRESH_TOKEN_ALREADY_ROTATED
   * - rotated earlier → theft assumed: the whole family is revoked → REFRESH_TOKEN_REUSED
   * - owner blocked → family revoked → ACCOUNT_BLOCKED
   */
  async rotateRefreshToken(
    token: string,
    device: Omit<DeviceInfo, 'deviceName' | 'platform'>,
  ): Promise<RotatedRefreshToken> {
    const now = new Date();
    const current = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(token) },
      select: {
        id: true,
        userId: true,
        familyId: true,
        deviceName: true,
        platform: true,
        expiresAt: true,
        revokedAt: true,
        replacedById: true,
        user: { select: { isBlocked: true } },
      },
    });

    if (!current) throw this.invalid();

    if (current.revokedAt) {
      if (!current.replacedById) throw this.invalid(); // logged out or revoked
      const sinceRotation = (now.getTime() - current.revokedAt.getTime()) / 1000;
      if (sinceRotation <= AUTH_RULES.REFRESH_REUSE_GRACE_SECONDS) {
        throw new AppException(
          ERROR_CODES.REFRESH_TOKEN_ALREADY_ROTATED,
          'This refresh token was just rotated. Use the newest token.',
          HttpStatus.UNAUTHORIZED,
        );
      }
      await this.revokeFamily(current.familyId, 'reuse-detected');
      this.logger.warn(
        { userId: current.userId, familyId: current.familyId },
        'Refresh token reuse detected; family revoked',
      );
      throw new AppException(
        ERROR_CODES.REFRESH_TOKEN_REUSED,
        'This session was signed out for your security. Please sign in again.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (current.expiresAt <= now) throw this.invalid();

    if (current.user.isBlocked) {
      await this.revokeFamily(current.familyId, 'user-blocked');
      throw new AppException(
        ERROR_CODES.ACCOUNT_BLOCKED,
        'This account has been blocked.',
        HttpStatus.FORBIDDEN,
      );
    }

    const next = randomBytes(32).toString('base64url');
    const expiresAt = this.refreshExpiry();
    await this.prisma.$transaction(async (tx) => {
      // Conditional update: only one of two concurrent refreshes can win.
      const claimed = await tx.refreshToken.updateMany({
        where: { id: current.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'rotated', lastUsedAt: now },
      });
      if (claimed.count !== 1) {
        throw new AppException(
          ERROR_CODES.REFRESH_TOKEN_ALREADY_ROTATED,
          'This refresh token was just rotated. Use the newest token.',
          HttpStatus.UNAUTHORIZED,
        );
      }
      const created = await tx.refreshToken.create({
        data: {
          userId: current.userId,
          tokenHash: hashRefreshToken(next),
          familyId: current.familyId,
          deviceName: current.deviceName,
          platform: current.platform,
          ip: device.ip,
          userAgent: device.userAgent,
          expiresAt,
        },
        select: { id: true },
      });
      await tx.refreshToken.update({
        where: { id: current.id },
        data: { replacedById: created.id },
      });
    });

    return { userId: current.userId, token: next, expiresAt };
  }

  /** Logout: revokes the family of the given token. Unknown tokens are ignored (idempotent). */
  async revokeFamilyOfToken(token: string): Promise<void> {
    const found = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(token) },
      select: { familyId: true },
    });
    if (found) await this.revokeFamily(found.familyId, 'logout');
  }

  async revokeAllForUser(userId: string, reason: string): Promise<number> {
    const result = await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    return result.count;
  }

  private async revokeFamily(familyId: string, reason: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  private invalid(): AppException {
    return new AppException(
      ERROR_CODES.REFRESH_TOKEN_INVALID,
      'Your session has ended. Please sign in again.',
      HttpStatus.UNAUTHORIZED,
    );
  }
}
