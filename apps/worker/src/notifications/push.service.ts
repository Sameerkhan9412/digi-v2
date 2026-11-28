import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type WorkerEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** Expo accepts at most 100 messages per request. */
const CHUNK = 100;

export interface PushPayload {
  title: string;
  body: string | null;
  /** Web path from the notification (e.g. /messages/abc); the app maps it to a screen. */
  link: string | null;
}

interface ExpoTicket {
  status: 'ok' | 'error';
  details?: { error?: string };
}

/**
 * Push notifications for the mobile app through the Expo push service, which delivers to FCM
 * (Android) and APNs (iOS). Push is best effort: a failure is logged, never thrown, so it cannot
 * make a notification job retry (and re-send the email).
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    @Inject(ENV) private readonly env: WorkerEnv,
    private readonly prisma: PrismaService,
  ) {}

  /** Returns how many devices accepted the message. */
  async send(userId: string, payload: PushPayload): Promise<number> {
    if (!this.env.PUSH_ENABLED) return 0;
    const devices = await this.prisma.deviceToken.findMany({
      where: { userId },
      select: { id: true, token: true },
    });
    if (devices.length === 0) return 0;

    let accepted = 0;
    const dead: string[] = [];
    for (let i = 0; i < devices.length; i += CHUNK) {
      const chunk = devices.slice(i, i + CHUNK);
      try {
        const tickets = await this.post(
          chunk.map((device) => ({
            to: device.token,
            title: payload.title,
            body: payload.body ?? undefined,
            data: { link: payload.link },
            sound: 'default',
            channelId: 'default',
          })),
        );
        tickets.forEach((ticket, index) => {
          if (ticket.status === 'ok') accepted += 1;
          else if (ticket.details?.error === 'DeviceNotRegistered') dead.push(chunk[index]!.id);
        });
      } catch (error) {
        this.logger.warn({ err: error instanceof Error ? error.message : error }, 'Push failed');
      }
    }

    if (dead.length > 0) {
      // The phone uninstalled the app or revoked the token; stop sending to it.
      await this.prisma.deviceToken.deleteMany({ where: { id: { in: dead } } });
    }
    return accepted;
  }

  private async post(messages: object[]): Promise<ExpoTicket[]> {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'application/json',
    };
    if (this.env.EXPO_ACCESS_TOKEN) headers.authorization = `Bearer ${this.env.EXPO_ACCESS_TOKEN}`;
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Expo push service answered ${response.status}`);
    const body = (await response.json()) as { data?: ExpoTicket[] };
    return body.data ?? [];
  }
}
