import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES, type UserRole } from '@digimart/shared';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { AppException } from '../common/errors/app.exception';
import { AccessRevocationService } from './access-revocation.service';
import { IS_PUBLIC_KEY, ROLES_KEY } from './decorators';
import { TokenService } from './token.service';

function bearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

/**
 * Global guard. Secure by default: every route needs a valid access token unless `@Public()`.
 * On public routes a valid token is still read (masked contacts, "saved" flags) and an
 * invalid one is ignored.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly revocations: AccessRevocationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const req = context.switchToHttp().getRequest<Request>();
    const token = bearerToken(req);

    if (!token) {
      if (isPublic) return true;
      throw new AppException(
        ERROR_CODES.UNAUTHENTICATED,
        'Sign in to continue.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    let user;
    try {
      user = this.tokens.verifyAccessToken(token);
    } catch (error) {
      if (isPublic) return true;
      throw error;
    }
    // Blocked by an admin after this token was issued (ADR-0012).
    if (await this.revocations.isBlocked(user.id)) {
      throw new AppException(
        ERROR_CODES.ACCOUNT_BLOCKED,
        'This account has been blocked.',
        HttpStatus.FORBIDDEN,
      );
    }
    req.user = user;
    return true;
  }
}

/** Enforces `@Roles(...)`. Runs after JwtAuthGuard. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;
    const user = context.switchToHttp().getRequest<Request>().user;
    if (!user) {
      throw new AppException(
        ERROR_CODES.UNAUTHENTICATED,
        'Sign in to continue.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (!roles.includes(user.role)) {
      throw new AppException(
        ERROR_CODES.FORBIDDEN,
        'You do not have permission to do this.',
        HttpStatus.FORBIDDEN,
      );
    }
    return true;
  }
}

/** Rate limits per user when signed in, otherwise per IP. */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const user = (req as unknown as Request).user;
    return Promise.resolve(
      user ? `user:${user.id}` : `ip:${(req as unknown as Request).ip ?? 'unknown'}`,
    );
  }
}
