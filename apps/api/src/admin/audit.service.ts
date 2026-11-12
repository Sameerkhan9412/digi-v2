import { Injectable } from '@nestjs/common';
import { type AuditEntityType, type AuditEntry } from '@digimart/shared';
import { Prisma } from '@prisma/client';
import { type PageRequest } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';

type Db = Prisma.TransactionClient | PrismaService;

export interface AuditInput {
  actorId: string;
  /** Stable action name, e.g. "company.approve". */
  action: string;
  entityType: AuditEntityType;
  entityId: string;
  /** One line for the activity feed. */
  summary: string;
  reason?: string | null;
  /** Extra context, e.g. previous values. Never secrets or contact details. */
  metadata?: Record<string, Prisma.InputJsonValue | null>;
}

const entrySelect = {
  id: true,
  action: true,
  entityType: true,
  entityId: true,
  summary: true,
  metadata: true,
  createdAt: true,
  actor: { select: { id: true, name: true, email: true } },
} satisfies Prisma.AdminAuditLogSelect;

type EntryRecord = Prisma.AdminAuditLogGetPayload<{ select: typeof entrySelect }>;

function toEntry(row: EntryRecord): AuditEntry {
  const meta = row.metadata;
  const reason =
    meta && typeof meta === 'object' && !Array.isArray(meta) && typeof meta.reason === 'string'
      ? meta.reason
      : null;
  return {
    id: row.id,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    summary: row.summary,
    reason,
    actor: row.actor,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Append-only log of admin changes: who did what, to which record, and why (ADR-0012). */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** Write inside the caller's transaction when there is one, so the log never lies. */
  async record(input: AuditInput, db: Db = this.prisma): Promise<void> {
    await db.adminAuditLog.create({
      data: {
        actorId: input.actorId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        summary: input.summary.slice(0, 300),
        metadata: { ...input.metadata, ...(input.reason ? { reason: input.reason } : {}) },
      },
    });
  }

  async list(
    filter: { entityType?: AuditEntityType; entityId?: string },
    page: PageRequest,
  ): Promise<{ items: AuditEntry[]; total: number }> {
    const where: Prisma.AdminAuditLogWhereInput = {
      ...(filter.entityType ? { entityType: filter.entityType } : {}),
      ...(filter.entityId ? { entityId: filter.entityId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.adminAuditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: page.offset,
        take: page.limit,
        select: entrySelect,
      }),
      this.prisma.adminAuditLog.count({ where }),
    ]);
    return { items: rows.map(toEntry), total };
  }

  async recent(limit: number): Promise<AuditEntry[]> {
    const rows = await this.prisma.adminAuditLog.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: entrySelect,
    });
    return rows.map(toEntry);
  }
}
