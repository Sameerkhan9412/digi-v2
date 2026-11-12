import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  type AppNotification,
  CONFIGURABLE_NOTIFICATION_TYPES,
  ERROR_CODES,
  type NotificationPreference,
  notificationListQuerySchema,
  notificationPreferencesSchema,
  notificationSchema,
  unreadCountSchema,
  updateNotificationPreferencesSchema,
} from '@digimart/shared';
import { ApiBearerAuth, ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { type AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { AppException } from '../common/errors/app.exception';
import { Envelope } from '../common/interceptors/envelope.interceptor';
import { pageMeta, resolvePage } from '../common/pagination';
import { ApiErrorResponses } from '../common/swagger/api-envelope.decorator';
import { ApiOkEnvelope, ApiZodBody, ApiZodQuery } from '../common/zod/zod-openapi';
import { ZodValidationPipe } from '../common/zod/zod-validation.pipe';
import { PrismaService } from '../prisma/prisma.service';

const notificationListSchema = z.array(notificationSchema);

/** In-app notifications (bell icon). Rows are written by the worker; this module reads them. */
@ApiTags('notifications')
@ApiBearerAuth('accessToken')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ operationId: 'listNotifications', summary: 'My notifications, newest first' })
  @ApiZodQuery(notificationListQuerySchema)
  @ApiOkEnvelope({ name: 'NotificationList', schema: notificationListSchema }, { paginated: true })
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(notificationListQuerySchema))
    query: z.output<typeof notificationListQuerySchema>,
  ): Promise<Envelope<AppNotification[]>> {
    const page = resolvePage(query);
    const where = { userId: user.id, ...(query.unread ? { readAt: null } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: {
          id: true,
          type: true,
          title: true,
          body: true,
          link: true,
          readAt: true,
          createdAt: true,
        },
      }),
      this.prisma.notification.count({ where }),
    ]);
    const items = rows.map((row) => ({
      ...row,
      readAt: row.readAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    }));
    return new Envelope(items, pageMeta(total, page));
  }

  @Get('unread-count')
  @ApiOperation({
    operationId: 'countUnreadNotifications',
    summary: 'Unread count for the bell icon',
  })
  @ApiOkEnvelope({ name: 'UnreadCount', schema: unreadCountSchema })
  async unread(@CurrentUser() user: AuthUser): Promise<{ unread: number }> {
    return {
      unread: await this.prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    };
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ operationId: 'markNotificationRead', summary: 'Mark one notification as read' })
  @ApiNoContentResponse({ description: 'Marked as read' })
  @ApiErrorResponses({ status: 404, description: 'NOTIFICATION_NOT_FOUND' })
  async markRead(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    const result = await this.prisma.notification.updateMany({
      where: { id, userId: user.id },
      data: { readAt: new Date() },
    });
    if (result.count === 0) {
      throw new AppException(
        ERROR_CODES.NOTIFICATION_NOT_FOUND,
        'Notification not found.',
        HttpStatus.NOT_FOUND,
      );
    }
  }

  @Post('read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    operationId: 'markAllNotificationsRead',
    summary: 'Mark all notifications as read',
  })
  @ApiNoContentResponse({ description: 'All marked as read' })
  async markAllRead(@CurrentUser() user: AuthUser): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
  }

  @Get('preferences')
  @ApiOperation({
    operationId: 'getNotificationPreferences',
    summary: 'Per-type channel switches',
    description:
      'Every configurable type is returned; types never changed default to all channels on.',
  })
  @ApiOkEnvelope({ name: 'NotificationPreferences', schema: notificationPreferencesSchema })
  async preferences(@CurrentUser() user: AuthUser): Promise<NotificationPreference[]> {
    const rows = await this.prisma.notificationPreference.findMany({
      where: { userId: user.id },
      select: { type: true, email: true, inApp: true, push: true },
    });
    const byType = new Map(rows.map((row) => [row.type as string, row]));
    return CONFIGURABLE_NOTIFICATION_TYPES.map((type) => {
      const row = byType.get(type);
      return {
        type,
        email: row?.email ?? true,
        inApp: row?.inApp ?? true,
        push: row?.push ?? true,
      };
    });
  }

  @Put('preferences')
  @ApiOperation({
    operationId: 'updateNotificationPreferences',
    summary: 'Switch notification channels per type',
  })
  @ApiZodBody('UpdateNotificationPreferencesInput', updateNotificationPreferencesSchema)
  @ApiOkEnvelope({ name: 'NotificationPreferences', schema: notificationPreferencesSchema })
  @ApiErrorResponses({ status: 400, description: 'VALIDATION_FAILED' })
  async updatePreferences(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(updateNotificationPreferencesSchema))
    body: z.output<typeof updateNotificationPreferencesSchema>,
  ): Promise<NotificationPreference[]> {
    await this.prisma.$transaction(
      body.preferences.map((pref) =>
        this.prisma.notificationPreference.upsert({
          where: { userId_type: { userId: user.id, type: pref.type } },
          create: {
            userId: user.id,
            type: pref.type,
            email: pref.email,
            inApp: pref.inApp,
            push: pref.push,
          },
          update: { email: pref.email, inApp: pref.inApp, push: pref.push },
        }),
      ),
    );
    return this.preferences(user);
  }
}
