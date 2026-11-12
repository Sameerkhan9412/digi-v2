import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import { ERROR_CODES } from '@digimart/shared';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import { Roles } from '../auth/decorators';
import { AppException } from '../common/errors/app.exception';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Second check for admin routes (ADR-0012). The global RolesGuard trusts the role in the
 * 15-minute access token; for admin power that is not enough, so this guard re-reads the role
 * and block flag from the database on every call. A demoted or blocked admin loses access at
 * once.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const user = context.switchToHttp().getRequest<Request>().user;
    if (!user) {
      throw new AppException(
        ERROR_CODES.UNAUTHENTICATED,
        'Sign in to continue.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    const current = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { role: true, isBlocked: true },
    });
    if (!current || current.isBlocked || current.role !== Role.ADMIN) {
      throw new AppException(
        ERROR_CODES.FORBIDDEN,
        'You do not have permission to do this.',
        HttpStatus.FORBIDDEN,
      );
    }
    return true;
  }
}

/** Class decorator for every admin controller: ADMIN role (token) + live database check. */
export const AdminController = (tag: string) =>
  applyDecorators(
    ApiTags(tag),
    ApiBearerAuth('accessToken'),
    Roles('ADMIN'),
    UseGuards(AdminGuard),
    ApiErrorResponses(
      { status: 401, description: 'UNAUTHENTICATED' },
      { status: 403, description: 'FORBIDDEN (not an admin)' },
    ),
  );
