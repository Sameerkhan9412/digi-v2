import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import { type UserRole } from '@digimart/shared';
import type { Request } from 'express';
import { type AuthUser, type ClientContext } from './auth.types';

export const IS_PUBLIC_KEY = 'auth:isPublic';
export const ROLES_KEY = 'auth:roles';

/**
 * Every route requires a valid access token unless marked `@Public()`.
 * Public routes still read a valid token when present (viewer-dependent responses).
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Restrict a route to the given roles, e.g. `@Roles('SELLER')`. Implies authentication. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

/** The authenticated user. Use only on non-public routes (otherwise it may be undefined). */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<Request>();
  return req.user as AuthUser;
});

/** IP and user agent of the caller, for device tracking and audit logs. */
export const Client = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ClientContext => {
    const req = ctx.switchToHttp().getRequest<Request>();
    const userAgent = req.headers['user-agent'];
    return {
      ip: req.ip ?? null,
      userAgent: typeof userAgent === 'string' ? userAgent.slice(0, 255) : null,
    };
  },
);
