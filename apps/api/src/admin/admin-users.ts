import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type AdminUser,
  type AdminUserQuery,
  adminUserQuerySchema,
  adminUserSchema,
  blockUserSchema,
  ERROR_CODES,
  updateAdminUserSchema,
} from '@digimart/shared';
import { ApiOperation } from '@nestjs/swagger';
import { CompanyStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { AccessRevocationService } from '../auth/access-revocation.service';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { TokenService } from '../auth/token.service';
import { CmsService } from '../cms/cms.service';
import { AppException } from '../common/errors/app.exception';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { type PageRequest, pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { AdminController } from './admin.guard';
import { assertNotSelf, assertRoleChange } from './admin-rules';
import { AuditService } from './audit.service';

type Block = z.output<typeof blockUserSchema>;

const select = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  isBlocked: true,
  blockedReason: true,
  emailVerified: true,
  lastLoginAt: true,
  createdAt: true,
  company: { select: { id: true, name: true, slug: true, status: true } },
} satisfies Prisma.UserSelect;

type UserRecord = Prisma.UserGetPayload<{ select: typeof select }>;

const toUser = (row: UserRecord): AdminUser => ({
  ...row,
  emailVerified: row.emailVerified !== null,
  lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});

const SORTS: Record<AdminUserQuery['sort'], Prisma.UserOrderByWithRelationInput[]> = {
  newest: [{ createdAt: 'desc' }],
  oldest: [{ createdAt: 'asc' }],
  last_login: [{ lastLoginAt: { sort: 'desc', nulls: 'last' } }],
};

const nameOf = (user: { name: string | null; email: string }) => user.name ?? user.email;

/**
 * User management (ADR-0012): search, block / unblock (signs the user out everywhere at once)
 * and role changes (take effect at the user's next token refresh, within 15 minutes; admin
 * access is re-checked on every call).
 */
@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly tokens: TokenService,
    private readonly revocations: AccessRevocationService,
    private readonly cms: CmsService,
  ) {}

  async list(
    query: AdminUserQuery,
    page: PageRequest,
  ): Promise<{ items: AdminUser[]; total: number }> {
    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(query.blocked !== undefined ? { isBlocked: query.blocked } : {}),
      ...(query.q
        ? {
            OR: [
              { email: { contains: query.q, mode: 'insensitive' } },
              { name: { contains: query.q, mode: 'insensitive' } },
              { phone: { contains: query.q.replace(/\s+/g, '') } },
              { company: { name: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: [...SORTS[query.sort], { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items: rows.map(toUser), total };
  }

  async changeRole(admin: AuthUser, id: string, role: AdminUser['role']): Promise<AdminUser> {
    const current = await this.load(id);
    assertRoleChange({ actorId: admin.id, targetId: id, to: role, hasCompany: !!current.company });
    if (current.role === role) return toUser(current);

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({ where: { id }, data: { role }, select });
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'user.role',
          entityType: 'user',
          entityId: id,
          summary: `Changed ${nameOf(current)} from ${current.role} to ${role}`,
          metadata: { from: current.role, to: role },
        },
        tx,
      );
      return updated;
    });
    return toUser(row);
  }

  async block(admin: AuthUser, id: string, input: Block): Promise<AdminUser> {
    assertNotSelf(admin.id, id, 'block');
    const current = await this.load(id);
    const suspend =
      input.suspendCompany &&
      current.company &&
      current.company.status !== CompanyStatus.SUSPENDED &&
      current.company.status !== CompanyStatus.REJECTED;

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: { isBlocked: true, blockedReason: input.reason },
        select,
      });
      await this.audit.record(
        {
          actorId: admin.id,
          action: 'user.block',
          entityType: 'user',
          entityId: id,
          summary: `Blocked ${nameOf(current)}`,
          reason: input.reason,
        },
        tx,
      );
      if (suspend && current.company) {
        await tx.company.update({
          where: { id: current.company.id },
          data: {
            status: CompanyStatus.SUSPENDED,
            statusReason: input.reason,
            reviewedAt: new Date(),
          },
        });
        await this.audit.record(
          {
            actorId: admin.id,
            action: 'company.suspend',
            entityType: 'company',
            entityId: current.company.id,
            summary: `Suspended ${current.company.name} (owner blocked)`,
            reason: input.reason,
            metadata: { from: current.company.status, to: CompanyStatus.SUSPENDED },
          },
          tx,
        );
      }
      return updated;
    });

    // Sign out everywhere: refresh tokens die now, access tokens at the next request.
    await this.tokens.revokeAllForUser(id, 'blocked');
    await this.revocations.block(id);
    if (suspend) await this.cms.invalidateHome();
    return toUser(row);
  }

  async unblock(admin: AuthUser, id: string): Promise<AdminUser> {
    const current = await this.load(id);
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: { isBlocked: false, blockedReason: null },
        select,
      });
      if (current.isBlocked) {
        await this.audit.record(
          {
            actorId: admin.id,
            action: 'user.unblock',
            entityType: 'user',
            entityId: id,
            summary: `Unblocked ${nameOf(current)}`,
          },
          tx,
        );
      }
      return updated;
    });
    await this.revocations.unblock(id);
    return toUser(row);
  }

  private async load(id: string): Promise<UserRecord> {
    const user = await this.prisma.user.findUnique({ where: { id }, select });
    if (!user) {
      throw new AppException(ERROR_CODES.USER_NOT_FOUND, 'User not found.', HttpStatus.NOT_FOUND);
    }
    return user;
  }
}

@AdminController('admin')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  @ApiOperation({
    operationId: 'listAdminUsers',
    summary: 'Users: search by name, email, phone or company; filter by role or blocked',
  })
  @ApiZodQuery(adminUserQuerySchema)
  @ApiOkEnvelope({ name: 'AdminUserList', schema: z.array(adminUserSchema) }, { paginated: true })
  async list(
    @Query(new ZodValidationPipe(adminUserQuerySchema)) query: AdminUserQuery,
  ): Promise<Envelope<AdminUser[]>> {
    const page = resolvePage(query);
    const result = await this.users.list(query, page);
    return new Envelope(result.items, pageMeta(result.total, page));
  }

  @Patch(':id')
  @ApiOperation({
    operationId: 'updateAdminUser',
    summary: 'Change a user’s role',
    description:
      'SELLER requires a company; a company owner cannot become a BUYER (suspend the company instead). You cannot change your own role. Takes effect at the user’s next token refresh (within 15 minutes); admin access is re-checked on every request.',
  })
  @ApiZodBody('UpdateAdminUserInput', updateAdminUserSchema)
  @ApiOkEnvelope({ name: 'AdminUser', schema: adminUserSchema })
  @ApiErrorResponses(
    { status: 403, description: 'ADMIN_SELF_ACTION' },
    { status: 404, description: 'USER_NOT_FOUND' },
    { status: 409, description: 'ROLE_CHANGE_NOT_ALLOWED' },
  )
  update(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAdminUserSchema))
    body: z.output<typeof updateAdminUserSchema>,
  ): Promise<AdminUser> {
    return this.users.changeRole(admin, id, body.role);
  }

  @Post(':id/block')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'blockAdminUser',
    summary: 'Block a user and sign them out of every device at once',
    description:
      'Optionally suspends their company too (`suspendCompany: true`), which hides its listings.',
  })
  @ApiZodBody('BlockUserInput', blockUserSchema)
  @ApiOkEnvelope({ name: 'AdminUser', schema: adminUserSchema })
  @ApiErrorResponses(
    { status: 403, description: 'ADMIN_SELF_ACTION' },
    { status: 404, description: 'USER_NOT_FOUND' },
  )
  block(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(blockUserSchema)) body: Block,
  ): Promise<AdminUser> {
    return this.users.block(admin, id, body);
  }

  @Post(':id/unblock')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'unblockAdminUser',
    summary: 'Unblock a user (a suspended company stays suspended until approved again)',
  })
  @ApiOkEnvelope({ name: 'AdminUser', schema: adminUserSchema })
  @ApiErrorResponses({ status: 404, description: 'USER_NOT_FOUND' })
  unblock(@CurrentUser() admin: AuthUser, @Param('id') id: string): Promise<AdminUser> {
    return this.users.unblock(admin, id);
  }
}
