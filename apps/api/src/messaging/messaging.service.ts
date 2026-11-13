import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  type AttachmentInput,
  ERROR_CODES,
  LEAD_RULES,
  type Message,
  REALTIME_EVENTS,
  type ReadEvent,
  type Thread,
  type MessageEvent,
} from '@digimart/shared';
import { EnquiryStatus, MessageKind, Prisma } from '@prisma/client';
import { type AuthUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { toImageOrNull } from '../common/media/images';
import { type PageRequest } from '../common/pagination';
import { MediaService } from '../media/media.service';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { RedisService } from '../redis/redis.service';

type Db = Prisma.TransactionClient | PrismaService;

const threadSelect = {
  id: true,
  companyId: true,
  buyerId: true,
  name: true,
  email: true,
  status: true,
  source: true,
  lastMessageAt: true,
  product: { select: { name: true } },
  requirement: { select: { title: true } },
  company: { select: { name: true, slug: true, logo: true, ownerId: true } },
} satisfies Prisma.EnquirySelect;

type ThreadRow = Prisma.EnquiryGetPayload<{ select: typeof threadSelect }>;

const messageSelect = {
  id: true,
  kind: true,
  body: true,
  attachments: true,
  quotationId: true,
  senderId: true,
  readAt: true,
  createdAt: true,
  sender: { select: { name: true } },
} satisfies Prisma.MessageSelect;

type MessageRow = Prisma.MessageGetPayload<{ select: typeof messageSelect }>;

export interface ThreadAccess {
  thread: ThreadRow;
  role: 'buyer' | 'seller';
}

export function threadSubject(row: {
  source: string;
  product: { name: string } | null;
  requirement: { title: string } | null;
}): string {
  if (row.product) return row.product.name;
  if (row.requirement) return row.requirement.title;
  if (row.source === 'CONTACT_REVEAL') return 'Contact details viewed';
  return row.source === 'WEBSITE' ? 'Enquiry from your website' : 'General enquiry';
}

/** Messages that count as unread for `userId`: not system, not read, not sent by them. */
export function unreadWhere(userId: string): Prisma.MessageWhereInput {
  return {
    readAt: null,
    kind: { not: MessageKind.SYSTEM },
    OR: [{ senderId: null }, { senderId: { not: userId } }],
  };
}

function snippet(text: string, max = 140): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/**
 * Conversation threads. A thread is an Enquiry (marketplace enquiry, buy-lead quotation
 * thread or contact reveal); participants are the buyer and the selling company's owner.
 * Non-participants get THREAD_NOT_FOUND (404), never 403, so threads cannot be discovered.
 */
@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly media: MediaService,
    private readonly notifications: NotificationService,
    private readonly realtime: RealtimeService,
  ) {}

  async access(threadId: string, user: AuthUser): Promise<ThreadAccess> {
    const thread = await this.prisma.enquiry.findUnique({
      where: { id: threadId },
      select: threadSelect,
    });
    if (thread && thread.buyerId && thread.buyerId === user.id) return { thread, role: 'buyer' };
    if (thread && user.companyId && thread.companyId === user.companyId)
      return { thread, role: 'seller' };
    throw new AppException(
      ERROR_CODES.THREAD_NOT_FOUND,
      'Conversation not found.',
      HttpStatus.NOT_FOUND,
    );
  }

  private participantsWhere(user: AuthUser): Prisma.EnquiryWhereInput {
    return {
      OR: [{ buyerId: user.id }, ...(user.companyId ? [{ companyId: user.companyId }] : [])],
    };
  }

  list(user: AuthUser, page: PageRequest): Promise<{ items: Thread[]; total: number }> {
    return this.threadsWhere(user, this.participantsWhere(user), page);
  }

  /** One thread's header (subject, counterpart, status, unread). Participants only. */
  async one(threadId: string, user: AuthUser): Promise<Thread> {
    const { items } = await this.threadsWhere(
      user,
      { AND: [{ id: threadId }, this.participantsWhere(user)] },
      { offset: 0, limit: 1, page: 1 },
    );
    const thread = items[0];
    if (!thread) {
      throw new AppException(
        ERROR_CODES.THREAD_NOT_FOUND,
        'Conversation not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return thread;
  }

  private async threadsWhere(
    user: AuthUser,
    where: Prisma.EnquiryWhereInput,
    page: PageRequest,
  ): Promise<{ items: Thread[]; total: number }> {
    const [rows, total] = await Promise.all([
      this.prisma.enquiry.findMany({
        where,
        orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: {
          ...threadSelect,
          messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { body: true } },
        },
      }),
      this.prisma.enquiry.count({ where }),
    ]);
    const unread = await this.unreadByThread(
      rows.map((row) => row.id),
      user.id,
    );
    const items = rows.map((row): Thread => {
      // A seller messaging their own company's thread as buyer is impossible (own-company
      // enquiries are refused), so buyerId decides the side.
      const role = row.buyerId === user.id ? 'buyer' : 'seller';
      return {
        id: row.id,
        role,
        subject: threadSubject(row),
        counterpart:
          role === 'buyer'
            ? { name: row.company.name, image: toImageOrNull(row.company.logo, row.company.name) }
            : { name: row.name, image: null },
        status: row.status,
        lastMessage: row.messages[0] ? snippet(row.messages[0].body) : null,
        lastMessageAt: row.lastMessageAt.toISOString(),
        unreadCount: unread.get(row.id) ?? 0,
      };
    });
    return { items, total };
  }

  private async unreadByThread(threadIds: string[], userId: string): Promise<Map<string, number>> {
    if (threadIds.length === 0) return new Map();
    const rows = await this.prisma.message.groupBy({
      by: ['enquiryId'],
      where: { enquiryId: { in: threadIds }, ...unreadWhere(userId) },
      _count: { _all: true },
    });
    return new Map(rows.map((row) => [row.enquiryId, row._count._all]));
  }

  async unreadCount(user: AuthUser): Promise<number> {
    return this.prisma.message.count({
      where: { enquiry: this.participantsWhere(user), ...unreadWhere(user.id) },
    });
  }

  /** Newest first; opening the thread marks the other party's messages as read. */
  async messages(
    threadId: string,
    user: AuthUser,
    page: PageRequest,
  ): Promise<{ items: Message[]; total: number }> {
    const { thread, role } = await this.access(threadId, user);
    const where = { enquiryId: thread.id };
    const [rows, total] = await Promise.all([
      this.prisma.message.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: messageSelect,
      }),
      this.prisma.message.count({ where }),
    ]);
    await this.markReadFor(thread, role, user);

    const items = rows.map((row) => this.view(row, thread, user.id));
    return { items, total };
  }

  /** One message as `viewerId` sees it (`mine`, who it is from). */
  private view(row: MessageRow, thread: ThreadRow, viewerId: string): Message {
    const fromSeller = row.senderId !== null && row.senderId !== thread.buyerId;
    return {
      id: row.id,
      kind: row.kind,
      body: row.body,
      attachments: parseAttachments(row.attachments),
      quotationId: row.quotationId,
      mine: row.senderId === viewerId,
      senderName:
        row.kind === MessageKind.SYSTEM
          ? 'Digimart 360'
          : fromSeller
            ? thread.company.name
            : (row.sender?.name ?? thread.name),
      readAt: row.readAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  /** The user on the other side of the thread; null for a guest buyer (no account). */
  counterpartId(thread: ThreadRow, role: 'buyer' | 'seller'): string | null {
    return role === 'buyer' ? thread.company.ownerId : thread.buyerId;
  }

  /** Marks the other side's messages read and tells them (live) when something changed. */
  private async markReadFor(
    thread: ThreadRow,
    role: 'buyer' | 'seller',
    user: AuthUser,
  ): Promise<number> {
    const at = new Date();
    const { count } = await this.prisma.message.updateMany({
      where: { enquiryId: thread.id, ...unreadWhere(user.id) },
      data: { readAt: at },
    });
    const other = this.counterpartId(thread, role);
    if (count > 0 && other) {
      const event: ReadEvent = { threadId: thread.id, at: at.toISOString() };
      this.realtime.emitToUser(other, REALTIME_EVENTS.READ, event);
    }
    return count;
  }

  /** "I have this conversation open": mark read (used by the live channel). */
  async markRead(threadId: string, user: AuthUser): Promise<number> {
    const { thread, role } = await this.access(threadId, user);
    return this.markReadFor(thread, role, user);
  }

  /**
   * Pushes a stored message to both participants' open sessions. Called after the transaction
   * that wrote it committed; a failure only means the other side sees it on the next fetch.
   */
  async announce(threadId: string, messageId: string): Promise<void> {
    try {
      const [thread, row] = await Promise.all([
        this.prisma.enquiry.findUnique({ where: { id: threadId }, select: threadSelect }),
        this.prisma.message.findUnique({ where: { id: messageId }, select: messageSelect }),
      ]);
      if (!thread || !row) return;
      const participants = new Set(
        [thread.buyerId, thread.company.ownerId].filter((id): id is string => Boolean(id)),
      );
      for (const userId of participants) {
        const event: MessageEvent = { threadId, message: this.view(row, thread, userId) };
        this.realtime.emitToUser(userId, REALTIME_EVENTS.MESSAGE, event);
      }
    } catch (error) {
      this.logger.warn({ threadId, messageId, err: (error as Error).message }, 'announce failed');
    }
  }

  async send(
    threadId: string,
    user: AuthUser,
    input: { body: string; attachments: AttachmentInput[] },
  ): Promise<Message> {
    const { thread, role } = await this.access(threadId, user);
    for (const attachment of input.attachments) {
      if (!this.media.isOwnedUpload(user, attachment)) {
        throw new AppException(
          ERROR_CODES.MEDIA_FORBIDDEN,
          'Attach files you uploaded yourself.',
          HttpStatus.FORBIDDEN,
        );
      }
    }
    const message = await this.prisma.$transaction(async (tx) => {
      const created = await this.post(tx, thread.id, {
        senderId: user.id,
        body: input.body,
        attachments: input.attachments,
      });
      // The seller's first reply moves the lead along the pipeline.
      if (role === 'seller' && thread.status === EnquiryStatus.NEW) {
        await tx.enquiry.update({
          where: { id: thread.id },
          data: { status: EnquiryStatus.CONTACTED, isRead: true },
        });
      }
      return created;
    });

    await this.notifyCounterpart(thread, role, input.body);
    void this.announce(thread.id, message.id);
    return {
      id: message.id,
      kind: message.kind,
      body: message.body,
      attachments: parseAttachments(message.attachments),
      quotationId: null,
      mine: true,
      senderName: role === 'seller' ? thread.company.name : thread.name,
      readAt: null,
      createdAt: message.createdAt.toISOString(),
    };
  }

  /** Low-level append used by enquiries, quotations and replies (inside their transactions). */
  async post(
    db: Db,
    threadId: string,
    message: {
      senderId: string | null;
      body: string;
      kind?: MessageKind;
      attachments?: AttachmentInput[];
      quotationId?: string;
      /** Leave the buyer's own opening message unread for the seller. */
      at?: Date;
    },
  ) {
    const at = message.at ?? new Date();
    const created = await db.message.create({
      data: {
        enquiryId: threadId,
        senderId: message.senderId,
        kind: message.kind ?? MessageKind.TEXT,
        body: message.body,
        attachments: (message.attachments ?? []).map((a) => ({
          url: a.url,
          publicId: a.publicId,
          name: a.name,
          type: a.type ?? null,
        })),
        quotationId: message.quotationId ?? null,
        createdAt: at,
      },
      select: { id: true, kind: true, body: true, attachments: true, createdAt: true },
    });
    await db.enquiry.update({ where: { id: threadId }, data: { lastMessageAt: at } });
    return created;
  }

  /** At most one "new message" notification per recipient per thread every 10 minutes. */
  private async notifyCounterpart(
    thread: ThreadRow,
    senderRole: 'buyer' | 'seller',
    body: string,
  ): Promise<void> {
    const recipientId = senderRole === 'buyer' ? thread.company.ownerId : thread.buyerId;
    const recipientEmail = senderRole === 'seller' && !thread.buyerId ? thread.email : null;
    const recipientKey = recipientId ?? recipientEmail;
    if (!recipientKey) return;
    const fresh = await this.redis.client
      .set(
        `notify:message:${thread.id}:${recipientKey}`,
        '1',
        'EX',
        LEAD_RULES.MESSAGE_EMAIL_COOLDOWN_SECONDS,
        'NX',
      )
      .catch(() => 'OK');
    if (fresh !== 'OK') return;
    const from = senderRole === 'buyer' ? thread.name : thread.company.name;
    await this.notifications.notify({
      userId: recipientId,
      email: recipientId ? null : recipientEmail,
      type: 'MESSAGE_NEW',
      title: `New message from ${from}`,
      body: snippet(body, 200),
      link: `/messages/${thread.id}`,
      details: [['About', threadSubject(thread)]],
      ctaLabel: 'Reply',
    });
  }
}

export function parseAttachments(value: Prisma.JsonValue): Message['attachments'] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const record = item as Record<string, unknown>;
    if (typeof record.url !== 'string' || typeof record.publicId !== 'string') return [];
    return [
      {
        url: record.url,
        publicId: record.publicId,
        name: typeof record.name === 'string' ? record.name : 'Attachment',
        type: typeof record.type === 'string' ? record.type : null,
      },
    ];
  });
}
