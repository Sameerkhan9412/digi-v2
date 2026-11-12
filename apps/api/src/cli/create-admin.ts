/**
 * Creates the first admin, or promotes an existing account (ADR-0012).
 *
 *   pnpm admin:create --email ops@example.com --name "Asha Rao"      (development)
 *   node dist/cli/create-admin.js --email ops@example.com            (inside the API image)
 *
 * There is no password: the admin signs in at /login with an email code like everyone else,
 * so the email address must be a real, monitored inbox. Re-running it is safe.
 */
/* eslint-disable no-console -- a command-line tool reports to stdout */
import { parseArgs } from 'node:util';
import { emailSchema, personNameSchema } from '@digimart/shared';
import { PrismaClient, Role } from '@prisma/client';

const USAGE =
  'Usage: create-admin --email <address> [--name "<full name>"] [--unblock]\n' +
  '  --unblock   also lift a block on an existing account';

function fail(message: string): never {
  console.error(`create-admin: ${message}\n\n${USAGE}`);
  process.exit(1);
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      name: { type: 'string' },
      unblock: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
    // pnpm forwards a literal "--" before script arguments.
    args: process.argv.slice(2).filter((arg) => arg !== '--'),
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }
  const email = emailSchema.safeParse(values.email ?? '');
  if (!email.success) fail('a valid --email is required.');
  const name = values.name === undefined ? undefined : personNameSchema.safeParse(values.name);
  if (name && !name.success) fail(name.error.issues[0]?.message ?? 'invalid --name');

  const prisma = new PrismaClient();
  try {
    const existing = await prisma.user.findUnique({
      where: { email: email.data },
      select: { id: true, role: true, isBlocked: true, company: { select: { name: true } } },
    });
    if (existing?.isBlocked && !values.unblock) {
      fail(`${email.data} is blocked. Re-run with --unblock if that is intended.`);
    }

    const user = await prisma.user.upsert({
      where: { email: email.data },
      create: { email: email.data, name: name?.data ?? null, role: Role.ADMIN },
      update: {
        role: Role.ADMIN,
        ...(name ? { name: name.data } : {}),
        ...(values.unblock ? { isBlocked: false, blockedReason: null } : {}),
      },
      select: { id: true, email: true },
    });
    await prisma.adminAuditLog.create({
      data: {
        actorId: null,
        action: existing ? 'user.role' : 'user.create-admin',
        entityType: 'user',
        entityId: user.id,
        summary: existing
          ? `Promoted ${user.email} to ADMIN from the command line`
          : `Created admin ${user.email} from the command line`,
        metadata: existing ? { from: existing.role, to: Role.ADMIN } : {},
      },
    });

    if (existing?.role === Role.ADMIN) console.log(`${user.email} was already an admin.`);
    else console.log(`${user.email} is now an admin.`);
    if (existing?.company) {
      console.warn(
        `Note: this account owns "${existing.company.name}". Seller tools need the SELLER role; ` +
          'consider a separate account for administration.',
      );
    }
    console.log(
      'Sign in at /login with an email code. Existing sessions pick up the role within 15 minutes.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
