import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import { ERROR_CODES } from '@digimart/shared';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CrmStaffRole, Role } from '@prisma/client';
import type { Request } from 'express';
import { AppException } from '../common/errors/app.exception';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { PrismaService } from '../prisma/prisma.service';

/** What the signed-in person may do in the CRM. Re-read from the database on every call. */
export interface CrmAccess {
  userId: string;
  role: 'ADMIN' | CrmStaffRole;
  /** ALL: every lead. OWN: only leads assigned to this person (telecallers). */
  scope: 'ALL' | 'OWN';
  /** May change data (assign, edit). Viewers are read-only. */
  canWrite: boolean;
}

type CrmRequest = Request & { crm?: CrmAccess };

const forbidden = () =>
  new AppException(
    ERROR_CODES.FORBIDDEN,
    'You do not have permission to do this.',
    HttpStatus.FORBIDDEN,
  );

/**
 * Gate for every CRM route (ADR-0028). Admins have full access; other people need an active
 * CrmStaff record. Roles are checked against the database each time, so removing someone from
 * the team (or blocking them) takes effect at once, not when their 15-minute token expires.
 */
@Injectable()
export class CrmGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<CrmRequest>();
    const user = request.user;
    if (!user) {
      throw new AppException(
        ERROR_CODES.UNAUTHENTICATED,
        'Sign in to continue.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    const current = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: {
        role: true,
        isBlocked: true,
        crmStaff: { select: { role: true, isActive: true } },
      },
    });
    if (!current || current.isBlocked) throw forbidden();
    if (current.role === Role.ADMIN) {
      request.crm = { userId: user.id, role: 'ADMIN', scope: 'ALL', canWrite: true };
      return true;
    }
    const staff = current.crmStaff;
    if (!staff?.isActive) throw forbidden();
    request.crm = {
      userId: user.id,
      role: staff.role,
      scope: staff.role === CrmStaffRole.TELECALLER ? 'OWN' : 'ALL',
      canWrite: staff.role !== CrmStaffRole.VIEWER,
    };
    return true;
  }
}

/** The caller's CRM access, set by CrmGuard. */
export const CurrentCrm = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const access = context.switchToHttp().getRequest<CrmRequest>().crm;
  if (!access) throw forbidden();
  return access;
});

export const CrmController = (tag: string) =>
  applyDecorators(
    ApiTags(tag),
    ApiBearerAuth('accessToken'),
    UseGuards(CrmGuard),
    ApiErrorResponses(
      { status: 401, description: 'UNAUTHENTICATED' },
      { status: 403, description: 'FORBIDDEN (not an admin or CRM team member)' },
    ),
  );
