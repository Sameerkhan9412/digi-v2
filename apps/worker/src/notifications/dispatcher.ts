import { Inject, Injectable, Logger } from '@nestjs/common';
import { type NotificationChannel, type NotificationJob } from '@digimart/shared';
import { ENV, type WorkerEnv } from '../config/env';
import { MailerService } from '../email/mailer.service';
import { notificationEmail } from '../email/templates';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from './push.service';

/** Types users cannot switch off. */
const MANDATORY: NotificationJob['type'][] = ['ACCOUNT', 'SYSTEM', 'BILLING'];

export interface DispatchResult {
  delivered: NotificationChannel[];
  skipped: { channel: NotificationChannel; reason: string }[];
}

/**
 * Fans a notification out to channels (brief: email, in-app, push, WhatsApp):
 * - email: rendered and sent over SMTP (to the account email, or the guest's email)
 * - inApp: a Notification row, read by GET /notifications
 * - push: the mobile app, through the Expo push service (see PushService)
 * - whatsapp: a no-op while WHATSAPP_ENABLED=false
 * Per-type preferences are honoured; blocked users get nothing.
 */
@Injectable()
export class NotificationDispatcher {
  private readonly logger = new Logger(NotificationDispatcher.name);

  constructor(
    @Inject(ENV) private readonly env: WorkerEnv,
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    private readonly push: PushService,
  ) {}

  async dispatch(
    job: NotificationJob,
    options: { isRetry?: boolean } = {},
  ): Promise<DispatchResult> {
    const result: DispatchResult = { delivered: [], skipped: [] };
    let email = job.email ?? null;
    let prefs = { email: true, inApp: true, push: true };

    if (job.userId) {
      const user = await this.prisma.user.findUnique({
        where: { id: job.userId },
        select: { email: true, isBlocked: true },
      });
      if (!user || user.isBlocked) {
        for (const channel of ['email', 'inApp', 'push', 'whatsapp'] as const) {
          result.skipped.push({ channel, reason: user ? 'user blocked' : 'user not found' });
        }
        return result;
      }
      email = user.email;
      if (!MANDATORY.includes(job.type)) {
        const stored = await this.prisma.notificationPreference.findUnique({
          where: { userId_type: { userId: job.userId, type: job.type } },
          select: { email: true, inApp: true, push: true },
        });
        if (stored) prefs = stored;
      }
    }

    // In-app first. On a retry (e.g. SMTP failed last time) don't create a duplicate row.
    if (!job.userId) {
      result.skipped.push({ channel: 'inApp', reason: 'guest recipient' });
    } else if (!prefs.inApp) {
      result.skipped.push({ channel: 'inApp', reason: 'switched off' });
    } else {
      const duplicate =
        options.isRetry &&
        (await this.prisma.notification.findFirst({
          where: {
            userId: job.userId,
            type: job.type,
            title: job.title,
            link: job.link ?? null,
            createdAt: { gte: new Date(Date.now() - 6 * 3600 * 1000) },
          },
          select: { id: true },
        }));
      if (!duplicate) {
        await this.prisma.notification.create({
          data: {
            userId: job.userId,
            type: job.type,
            title: job.title,
            body: job.body,
            link: job.link ?? null,
          },
        });
      }
      result.delivered.push('inApp');
    }

    if (job.inAppOnly) {
      result.skipped.push({ channel: 'email', reason: 'sent separately' });
    } else if (!email) {
      result.skipped.push({ channel: 'email', reason: 'no address' });
    } else if (!prefs.email) {
      result.skipped.push({ channel: 'email', reason: 'switched off' });
    } else {
      const ctaUrl = job.link ? new URL(job.link, this.env.WEB_URL).toString() : null;
      await this.mailer.send(
        email,
        notificationEmail({
          title: job.title,
          body: job.body,
          details: job.details,
          ctaLabel: job.ctaLabel,
          ctaUrl,
          webUrl: this.env.WEB_URL,
          mandatory: MANDATORY.includes(job.type),
        }),
      );
      result.delivered.push('email');
    }

    // Push goes to the account's phones. A retry means an earlier step failed after push may have
    // already gone out, so it is not repeated.
    if (!job.userId) {
      result.skipped.push({ channel: 'push', reason: 'guest recipient' });
    } else if (!prefs.push) {
      result.skipped.push({ channel: 'push', reason: 'switched off' });
    } else if (options.isRetry) {
      result.skipped.push({ channel: 'push', reason: 'retry' });
    } else {
      const accepted = await this.push.send(job.userId, {
        title: job.title,
        body: job.body,
        link: job.link ?? null,
      });
      if (accepted > 0) result.delivered.push('push');
      else result.skipped.push({ channel: 'push', reason: 'no registered device' });
    }
    result.skipped.push({
      channel: 'whatsapp',
      reason: this.env.WHATSAPP_ENABLED ? 'provider not configured' : 'disabled',
    });

    this.logger.log(
      { type: job.type, userId: job.userId ?? null, delivered: result.delivered },
      'Notification dispatched',
    );
    return result;
  }
}
