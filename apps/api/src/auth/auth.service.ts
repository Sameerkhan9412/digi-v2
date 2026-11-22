import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  AUTH_RULES,
  type AuthSession,
  ERROR_CODES,
  type Me,
  type OtpRequestResult,
  type TokenPair,
} from '@digimart/shared';
import { OAuthProvider, Prisma } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { PrismaService } from '../prisma/prisma.service';
import { type MeRecord, toMe, UsersService } from '../users/users.service';
import { type ClientContext, type DeviceInfo } from './auth.types';
import { GoogleIdTokenVerifier } from './google-id-token.verifier';
import { OtpService } from './otp.service';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly otp: OtpService,
    private readonly tokens: TokenService,
    private readonly google: GoogleIdTokenVerifier,
    private readonly passwords: PasswordService,
  ) {}

  requestOtp(email: string, client: ClientContext): Promise<OtpRequestResult> {
    return this.otp.requestCode(email, client.ip);
  }

  async verifyOtp(email: string, code: string, device: DeviceInfo): Promise<AuthSession> {
    await this.otp.verifyCode(email, code);
    const { user, created } = await this.users.findOrCreateByEmail(email, {
      emailVerified: new Date(),
    });
    return this.startSession(user, created, device, { emailVerified: new Date() }, 'otp');
  }

  async signInWithPassword(
    email: string,
    password: string,
    device: DeviceInfo,
  ): Promise<AuthSession> {
    const found = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true, failedLoginCount: true, lockedUntil: true },
    });
    const invalid = () =>
      new AppException(
        ERROR_CODES.INVALID_CREDENTIALS,
        'Email or password is incorrect. You can also sign in with an email code.',
        HttpStatus.UNAUTHORIZED,
      );

    if (!found?.passwordHash) {
      // Unknown email, or an account that only uses codes: same answer, same timing.
      await this.passwords.verifyDecoy(password);
      throw invalid();
    }

    const now = new Date();
    if (found.lockedUntil && found.lockedUntil > now) {
      const retryAfterSeconds = Math.ceil((found.lockedUntil.getTime() - now.getTime()) / 1000);
      throw new AppException(
        ERROR_CODES.PASSWORD_LOGIN_LOCKED,
        'Too many wrong passwords. Sign in with an email code, or try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
        [{ retryAfterSeconds }],
      );
    }

    if (!(await this.passwords.verify(password, found.passwordHash))) {
      const failures = found.failedLoginCount + 1;
      const lock = failures >= AUTH_RULES.PASSWORD_MAX_FAILURES;
      await this.prisma.user.update({
        where: { id: found.id },
        data: {
          failedLoginCount: lock ? 0 : failures,
          lockedUntil: lock
            ? new Date(now.getTime() + AUTH_RULES.PASSWORD_LOCK_MINUTES * 60_000)
            : null,
        },
      });
      throw invalid();
    }

    if (found.failedLoginCount > 0 || found.lockedUntil) {
      await this.prisma.user.update({
        where: { id: found.id },
        data: { failedLoginCount: 0, lockedUntil: null },
      });
    }
    const user = await this.users.findById(found.id);
    return this.startSession(user, false, device, {}, 'password');
  }

  /** Set a password (signed in by code or Google), or change it by proving the current one. */
  async setPassword(
    userId: string,
    input: { currentPassword?: string; newPassword: string },
  ): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (user.passwordHash) {
      const ok =
        input.currentPassword !== undefined &&
        (await this.passwords.verify(input.currentPassword, user.passwordHash));
      if (!ok) {
        throw new AppException(
          ERROR_CODES.INVALID_CREDENTIALS,
          'Your current password is incorrect.',
          HttpStatus.BAD_REQUEST,
        );
      }
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: await this.passwords.hash(input.newPassword),
        passwordUpdatedAt: new Date(),
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
    this.logger.log({ userId, changed: Boolean(user.passwordHash) }, 'Password set');
  }

  async signInWithGoogle(idToken: string, device: DeviceInfo): Promise<AuthSession> {
    const profile = await this.google.verify(idToken);
    if (!profile.emailVerified) {
      throw new AppException(
        ERROR_CODES.GOOGLE_EMAIL_UNVERIFIED,
        'Your Google email address is not verified. Use email sign-in instead.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const linked = await this.prisma.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: {
          provider: OAuthProvider.GOOGLE,
          providerAccountId: profile.sub,
        },
      },
      select: { userId: true },
    });

    let user: MeRecord;
    let created = false;
    if (linked) {
      user = await this.users.findById(linked.userId);
    } else {
      // Link by verified email: Google has proven ownership of the address.
      ({ user, created } = await this.users.findOrCreateByEmail(profile.email, {
        name: profile.name,
        image: profile.picture,
        emailVerified: new Date(),
      }));
      try {
        await this.prisma.oAuthAccount.create({
          data: {
            userId: user.id,
            provider: OAuthProvider.GOOGLE,
            providerAccountId: profile.sub,
            email: profile.email,
          },
        });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'))
          throw error;
      }
    }

    return this.startSession(
      user,
      created,
      device,
      { emailVerified: new Date(), name: profile.name, image: profile.picture },
      'google',
    );
  }

  async refresh(refreshToken: string, client: ClientContext): Promise<TokenPair> {
    const rotated = await this.tokens.rotateRefreshToken(refreshToken, client);
    const user = await this.users.findById(rotated.userId);
    const access = this.tokens.signAccessToken({
      id: user.id,
      role: user.role,
      companyId: user.company?.id ?? null,
    });
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
      refreshToken: rotated.token,
      refreshTokenExpiresAt: rotated.expiresAt.toISOString(),
    };
  }

  logout(refreshToken: string): Promise<void> {
    return this.tokens.revokeFamilyOfToken(refreshToken);
  }

  async logoutAll(userId: string): Promise<void> {
    const count = await this.tokens.revokeAllForUser(userId, 'logout-all');
    this.logger.log({ userId, count }, 'Signed out of all devices');
  }

  async me(userId: string): Promise<Me> {
    return toMe(await this.users.findById(userId));
  }

  private async startSession(
    user: MeRecord,
    isNewUser: boolean,
    device: DeviceInfo,
    fill: { emailVerified?: Date; name?: string | null; image?: string | null },
    method: 'otp' | 'google' | 'password',
  ): Promise<AuthSession> {
    if (user.isBlocked) {
      throw new AppException(
        ERROR_CODES.ACCOUNT_BLOCKED,
        'This account has been blocked. Contact support.',
        HttpStatus.FORBIDDEN,
      );
    }
    const updated = await this.users.recordSignIn(user, fill);
    const access = this.tokens.signAccessToken({
      id: updated.id,
      role: updated.role,
      companyId: updated.company?.id ?? null,
    });
    const refresh = await this.tokens.issueRefreshToken(updated.id, device);
    this.logger.log(
      { userId: updated.id, method, platform: device.platform, isNewUser },
      'User signed in',
    );
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
      refreshToken: refresh.token,
      refreshTokenExpiresAt: refresh.expiresAt.toISOString(),
      isNewUser,
      user: toMe(updated),
    };
  }
}
