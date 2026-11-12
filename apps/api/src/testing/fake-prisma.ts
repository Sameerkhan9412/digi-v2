/**
 * Tiny in-memory stand-in for the Prisma delegates used by the auth services, so the token
 * rotation and OTP rules can be unit-tested without PostgreSQL. It supports only the query
 * shapes those services use (equality, null, gt/gte, increment, desc ordering by createdAt).
 * The API e2e suite covers the same flows against a real database.
 */
type Row = Record<string, unknown> & { id: string; createdAt: Date };
type Where = Record<string, unknown>;

let sequence = 0;
const nextId = () => `id_${(sequence += 1).toString().padStart(6, '0')}`;

function matches(row: Row, where: Where = {}): boolean {
  return Object.entries(where).every(([key, condition]) => {
    const value = row[key];
    if (condition === null) return value === null || value === undefined;
    if (condition instanceof Date)
      return value instanceof Date && value.getTime() === condition.getTime();
    if (typeof condition === 'object') {
      const c = condition as { gt?: Date; gte?: Date };
      const v = (value as Date).getTime();
      if (c.gt && !(v > c.gt.getTime())) return false;
      if (c.gte && !(v >= c.gte.getTime())) return false;
      return true;
    }
    return value === condition;
  });
}

function applyData(row: Row, data: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === 'object' && 'increment' in value) {
      row[key] = (row[key] as number) + (value as { increment: number }).increment;
    } else {
      row[key] = value;
    }
  }
}

class Table {
  rows: Row[] = [];

  constructor(private readonly defaults: Record<string, unknown> = {}) {}

  private sorted(orderBy?: { createdAt?: 'asc' | 'desc' }): Row[] {
    const rows = [...this.rows];
    if (orderBy?.createdAt) {
      rows.sort(
        (a, b) =>
          (a.createdAt.getTime() - b.createdAt.getTime()) * (orderBy.createdAt === 'desc' ? -1 : 1),
      );
    }
    return rows;
  }

  create = ({ data }: { data: Record<string, unknown> }) => {
    const row = { ...this.defaults, id: nextId(), createdAt: new Date(), ...data } as Row;
    this.rows.push(row);
    return Promise.resolve({ ...row });
  };

  findUnique = ({ where }: { where: Where }) =>
    Promise.resolve(this.rows.find((r) => matches(r, where)) ?? null);

  findFirst = ({ where, orderBy }: { where: Where; orderBy?: { createdAt?: 'asc' | 'desc' } }) =>
    Promise.resolve(this.sorted(orderBy).find((r) => matches(r, where)) ?? null);

  findMany = ({ where, orderBy }: { where: Where; orderBy?: { createdAt?: 'asc' | 'desc' } }) =>
    Promise.resolve(this.sorted(orderBy).filter((r) => matches(r, where)));

  update = ({ where, data }: { where: Where; data: Record<string, unknown> }) => {
    const row = this.rows.find((r) => matches(r, where));
    if (!row) return Promise.reject(new Error('Record not found'));
    applyData(row, data);
    return Promise.resolve({ ...row });
  };

  updateMany = ({ where, data }: { where: Where; data: Record<string, unknown> }) => {
    const rows = this.rows.filter((r) => matches(r, where));
    rows.forEach((row) => applyData(row, data));
    return Promise.resolve({ count: rows.length });
  };

  delete = ({ where }: { where: Where }) => {
    const index = this.rows.findIndex((r) => matches(r, where));
    const [removed] = this.rows.splice(index, 1);
    return Promise.resolve(removed);
  };
}

export class FakePrisma {
  readonly blockedUsers = new Set<string>();
  readonly emailOtp = new Table({ attempts: 0, usedAt: null });
  readonly refreshToken = new Table({ revokedAt: null, replacedById: null, revokedReason: null });

  constructor() {
    // findUnique on refreshToken may select the owning user's isBlocked flag.
    const findUnique = this.refreshToken.findUnique;
    this.refreshToken.findUnique = async (args) => {
      const row = await findUnique(args);
      return row
        ? { ...row, user: { isBlocked: this.blockedUsers.has(row.userId as string) } }
        : null;
    };
  }

  $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> {
    return fn(this);
  }
}
