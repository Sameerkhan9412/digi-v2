import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '@digimart/shared';
import { OAuth2Client } from 'google-auth-library';
import { AppException } from '../common/errors/app.exception';
import { type ApiEnv, ENV } from '../config/env';

export interface GoogleProfile {
  /** Stable Google account id. */
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
}

/** Abstract so e2e tests can substitute a fake verifier. */
export abstract class GoogleIdTokenVerifier {
  abstract verify(idToken: string): Promise<GoogleProfile>;
}

/**
 * Verifies Google ID tokens (signature, expiry, issuer) with google-auth-library against
 * the allow-listed client ids (web + Android).
 */
@Injectable()
export class GoogleAuthLibraryVerifier extends GoogleIdTokenVerifier {
  private readonly client = new OAuth2Client();

  constructor(@Inject(ENV) private readonly env: ApiEnv) {
    super();
  }

  async verify(idToken: string): Promise<GoogleProfile> {
    if (this.env.GOOGLE_CLIENT_IDS.length === 0) {
      throw new AppException(
        ERROR_CODES.GOOGLE_SIGN_IN_UNAVAILABLE,
        'Google sign-in is not available. Use email sign-in instead.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    let payload;
    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: this.env.GOOGLE_CLIENT_IDS,
      });
      payload = ticket.getPayload();
    } catch {
      payload = undefined;
    }
    if (!payload?.sub || !payload.email) {
      throw new AppException(
        ERROR_CODES.GOOGLE_TOKEN_INVALID,
        'Google sign-in failed. Please try again.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    return {
      sub: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: payload.email_verified === true,
      name: payload.name ?? null,
      picture: payload.picture ?? null,
    };
  }
}
