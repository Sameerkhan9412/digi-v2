import { type NotificationJob } from '@digimart/shared';
import { UnrecoverableError } from 'bullmq';
import { loadWorkerEnv } from '../config/env';
import { type MailerService } from '../email/mailer.service';
import { type RenderedEmail } from '../email/templates';
import { type PrismaService } from '../prisma/prisma.service';
import { NotificationDispatcher } from './dispatcher';
import { assertNotificationJob } from './notifications.processor';

const baseEnv = {
  REDIS_URL: 'redis://localhost:6379',
  SMTP_URL: 'smtp://localhost:1025',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  WEB_URL: 'https://digimart360.example',
};

function setup(
  options: {
    user?: { email: string; isBlocked: boolean } | null;
    prefs?: { email: boolean; inApp: boolean; push: boolean } | null;
    existing?: boolean;
    whatsapp?: boolean;
  } = {},
) {
  const notifications: Record<string, unknown>[] = [];
  const sent: { to: string; email: RenderedEmail }[] = [];
  const prisma = {
    user: {
      findUnique: jest
        .fn()
        .mockResolvedValue(
          options.user === undefined
            ? { email: 'owner@seller.example', isBlocked: false }
            : options.user,
        ),
    },
    notificationPreference: { findUnique: jest.fn().mockResolvedValue(options.prefs ?? null) },
    notification: {
      findFirst: jest.fn().mockResolvedValue(options.existing ? { id: 'n1' } : null),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        notifications.push(data);
        return Promise.resolve(data);
      }),
    },
  };
  const mailer = {
    send: jest.fn((to: string, email: RenderedEmail) => {
      sent.push({ to, email });
      return Promise.resolve();
    }),
  };
  const env = loadWorkerEnv({ ...baseEnv, WHATSAPP_ENABLED: options.whatsapp ? 'true' : 'false' });
  const dispatcher = new NotificationDispatcher(
    env,
    prisma as unknown as PrismaService,
    mailer as unknown as MailerService,
  );
  return { dispatcher, prisma, notifications, sent };
}

const job: NotificationJob = {
  userId: 'u1',
  type: 'ENQUIRY_NEW',
  title: 'New enquiry for Green Cardamom',
  body: 'Priya from Mumbai: need 50 kg',
  link: '/seller/enquiries/e1',
  details: [['Quantity', '50 Kg']],
  ctaLabel: 'View enquiry',
};

describe('NotificationDispatcher', () => {
  it('creates an in-app notification and emails the account address with an absolute link', async () => {
    const { dispatcher, notifications, sent } = setup();
    const result = await dispatcher.dispatch(job);
    expect(result.delivered).toEqual(['inApp', 'email']);
    expect(notifications[0]).toMatchObject({
      userId: 'u1',
      type: 'ENQUIRY_NEW',
      link: '/seller/enquiries/e1',
    });
    expect(sent[0]?.to).toBe('owner@seller.example');
    expect(sent[0]?.email.subject).toBe(job.title);
    expect(sent[0]?.email.html).toContain('https://digimart360.example/seller/enquiries/e1');
    expect(sent[0]?.email.text).toContain('Quantity: 50 Kg');
  });

  it('honours per-type preferences', async () => {
    const { dispatcher, notifications, sent } = setup({
      prefs: { email: false, inApp: true, push: true },
    });
    const result = await dispatcher.dispatch(job);
    expect(result.delivered).toEqual(['inApp']);
    expect(result.skipped).toEqual(
      expect.arrayContaining([{ channel: 'email', reason: 'switched off' }]),
    );
    expect(notifications).toHaveLength(1);
    expect(sent).toHaveLength(0);
  });

  it('always sends account and system messages', async () => {
    const { dispatcher, prisma } = setup({ prefs: { email: false, inApp: false, push: false } });
    const result = await dispatcher.dispatch({ ...job, type: 'ACCOUNT' });
    expect(result.delivered).toEqual(['inApp', 'email']);
    expect(prisma.notificationPreference.findUnique).not.toHaveBeenCalled();
  });

  it('emails guests (no account) without an in-app row', async () => {
    const { dispatcher, notifications, sent } = setup();
    const result = await dispatcher.dispatch({
      ...job,
      userId: null,
      email: 'guest@buyer.example',
      type: 'QUOTATION_NEW',
    });
    expect(result.delivered).toEqual(['email']);
    expect(notifications).toHaveLength(0);
    expect(sent[0]?.to).toBe('guest@buyer.example');
  });

  it('skips blocked or deleted users entirely', async () => {
    const blocked = setup({ user: { email: 'x@y.in', isBlocked: true } });
    expect((await blocked.dispatcher.dispatch(job)).delivered).toEqual([]);
    expect(blocked.sent).toHaveLength(0);
    const gone = setup({ user: null });
    expect((await gone.dispatcher.dispatch(job)).delivered).toEqual([]);
  });

  it('does not duplicate the in-app row when a failed job is retried', async () => {
    const { dispatcher, notifications, sent } = setup({ existing: true });
    await dispatcher.dispatch(job, { isRetry: true });
    expect(notifications).toHaveLength(0);
    expect(sent).toHaveLength(1);
  });

  it('keeps push unavailable and WhatsApp off behind its flag', async () => {
    const off = await setup().dispatcher.dispatch(job);
    expect(off.skipped).toEqual(
      expect.arrayContaining([
        { channel: 'push', reason: 'not available yet' },
        { channel: 'whatsapp', reason: 'disabled' },
      ]),
    );
    const on = await setup({ whatsapp: true }).dispatcher.dispatch(job);
    expect(on.delivered).not.toContain('whatsapp');
  });
});

describe('assertNotificationJob', () => {
  it('rejects malformed payloads without retrying', () => {
    expect(() =>
      assertNotificationJob({ title: 'x', body: 'y', type: 'NOPE', userId: 'u' }),
    ).toThrow(UnrecoverableError);
    expect(() => assertNotificationJob({ title: 'x', body: 'y', type: 'SYSTEM' })).toThrow(
      UnrecoverableError,
    );
    expect(assertNotificationJob(job)).toBe(job);
  });
});
