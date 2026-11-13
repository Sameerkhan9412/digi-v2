import { REALTIME_EVENTS } from '@digimart/shared';
import { type MediaService } from '../media/media.service';
import { type NotificationService } from '../notifications/notification.service';
import { type PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { type RedisService } from '../redis/redis.service';
import { MessagingService } from './messaging.service';

const thread = {
  id: 't1',
  companyId: 'co1',
  buyerId: 'buyer1',
  name: 'Ravi Buyer',
  email: 'ravi@example.com',
  status: 'NEW',
  source: 'MARKETPLACE',
  lastMessageAt: new Date(),
  product: null,
  requirement: null,
  company: { name: 'Acme Ltd', slug: 'acme', logo: null, ownerId: 'owner1' },
};

const row = (over: Record<string, unknown> = {}) => ({
  id: 'm1',
  kind: 'TEXT',
  body: 'Hello',
  attachments: [],
  quotationId: null,
  senderId: 'buyer1',
  readAt: null,
  createdAt: new Date('2026-11-16T10:00:00Z'),
  sender: { name: 'Ravi' },
  ...over,
});

function setup(threadRow: unknown = thread, messageRow: unknown = row()) {
  const emitted: { userId: string; event: string; payload: unknown }[] = [];
  const realtime = new RealtimeService();
  realtime.emitToUser = (userId, event, payload) => {
    emitted.push({ userId, event, payload });
  };
  const prisma = {
    enquiry: { findUnique: jest.fn(() => Promise.resolve(threadRow)) },
    message: {
      findUnique: jest.fn(() => Promise.resolve(messageRow)),
      updateMany: jest.fn(() => Promise.resolve({ count: 2 })),
    },
  } as unknown as PrismaService;
  const service = new MessagingService(
    prisma,
    {} as RedisService,
    {} as MediaService,
    {} as NotificationService,
    realtime,
  );
  return { service, emitted, prisma };
}

describe('MessagingService live events', () => {
  it('pushes a new message to both sides, each seeing it from their own point of view', async () => {
    const { service, emitted } = setup();
    await service.announce('t1', 'm1');

    expect(emitted.map((e) => e.userId).sort()).toEqual(['buyer1', 'owner1']);
    const forBuyer = emitted.find((e) => e.userId === 'buyer1')!.payload as {
      message: { mine: boolean };
    };
    const forSeller = emitted.find((e) => e.userId === 'owner1')!.payload as {
      threadId: string;
      message: { mine: boolean; senderName: string };
    };
    expect(forBuyer.message.mine).toBe(true);
    expect(forSeller.message.mine).toBe(false);
    expect(forSeller.message.senderName).toBe('Ravi');
    expect(forSeller.threadId).toBe('t1');
    expect(emitted.every((e) => e.event === REALTIME_EVENTS.MESSAGE)).toBe(true);
  });

  it('skips the buyer side of a guest enquiry (no account)', async () => {
    const { service, emitted } = setup({ ...thread, buyerId: null }, row({ senderId: null }));
    await service.announce('t1', 'm1');
    expect(emitted.map((e) => e.userId)).toEqual(['owner1']);
  });

  it('names the seller company on seller messages', async () => {
    const { service, emitted } = setup(
      thread,
      row({ senderId: 'owner1', sender: { name: 'Owner' } }),
    );
    await service.announce('t1', 'm1');
    const payload = emitted.find((e) => e.userId === 'buyer1')!.payload as {
      message: { senderName: string; mine: boolean };
    };
    expect(payload.message.senderName).toBe('Acme Ltd');
    expect(payload.message.mine).toBe(false);
  });

  it('never throws when the database or the socket layer fails', async () => {
    const { service, prisma } = setup();
    (prisma.enquiry.findUnique as jest.Mock).mockRejectedValueOnce(new Error('db down'));
    await expect(service.announce('t1', 'm1')).resolves.toBeUndefined();
  });

  it('tells the sender’s counterpart when a thread is marked read', async () => {
    const { service, emitted } = setup();
    // The seller opens the conversation: the buyer should learn their messages were read.
    (service as unknown as { access: unknown }).access = () =>
      Promise.resolve({ thread, role: 'seller' });
    await service.markRead('t1', { id: 'owner1', role: 'SELLER', companyId: 'co1' });
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({ userId: 'buyer1', event: REALTIME_EVENTS.READ });
  });
});
