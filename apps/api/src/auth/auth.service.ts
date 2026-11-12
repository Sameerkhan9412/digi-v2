import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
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
    method: 'otp' | 'google',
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
