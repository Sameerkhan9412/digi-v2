// Generates the Prisma client once, safely, for the API and the worker.
//
// Both packages use the same schema and the same generated client (one copy under
// node_modules/.pnpm/@prisma+client...). Run side by side, as `turbo run dev` does, they would
// both rewrite the engine file, and on Windows that fails with EPERM as soon as a process (the
// API that just started, or a second generate) has the file open. So:
//
//   1. Skip when the client already matches the schema (a stamp of the schema text and the
//      @prisma/client version, written after each successful generate). A normal start then
//      touches nothing, so starting the apps, or committing while they run, no longer fights
//      over the engine file.
//   2. Hold a lock while checking and generating, so two generates never overlap.
//
// Set PRISMA_GENERATE_FORCE=1 to generate regardless. Used by apps/api/scripts/db-generate.mjs
// and apps/worker/scripts/db-generate.mjs.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** A lock older than this was left by a process that died; it is broken. */
export const STALE_LOCK_MS = 60_000;
/** Waiting longer than this for a lock means something is wrong; take it over. */
export const WAIT_LOCK_MS = 120_000;

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Runs `task` while holding a lock directory (mkdir is atomic). The lock is always released. */
export function withLock(
  lockDir,
  task,
  {
    staleMs = STALE_LOCK_MS,
    waitMs = WAIT_LOCK_MS,
    pollMs = 200,
    now = Date.now,
    pause = sleep,
  } = {},
) {
  mkdirSync(dirname(lockDir), { recursive: true });
  const started = now();
  for (;;) {
    try {
      mkdirSync(lockDir);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    let age;
    try {
      age = now() - statSync(lockDir).mtimeMs;
    } catch {
      continue; // released between our attempt and the check: try again at once
    }
    if (age > staleMs || now() - started > waitMs) {
      rmSync(lockDir, { recursive: true, force: true });
      continue;
    }
    pause(pollMs);
  }
  try {
    return task();
  } finally {
    rmSync(lockDir, { recursive: true, force: true });
  }
}

/** Where the generated client lives for the package in `from`, and the @prisma/client version. */
export function locateClient(from) {
  const require = createRequire(join(from, 'package.json'));
  const packageDir = dirname(require.resolve('@prisma/client'));
  const { version } = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
  return { generated: join(packageDir, '..', '..', '.prisma', 'client'), version };
}

/** Identifies what a generated client was built from: the schema text and the client version. */
export function stampFor(schemaText, clientVersion) {
  return createHash('sha256')
    .update(schemaText.split('\r\n').join('\n'))
    .update('\0')
    .update(clientVersion)
    .digest('hex');
}

function runPrisma(schema, cwd) {
  // shell: true so the pnpm-provided `prisma` shim also resolves on Windows.
  const result = spawnSync('prisma', ['generate', '--schema', schema], {
    stdio: 'inherit',
    shell: true,
    cwd,
  });
  return result.status ?? 1;
}

/**
 * Generates the client for `schema` (a path relative to `from`, the calling package's folder)
 * unless it is already up to date. Returns the process exit status.
 */
export function generateClient({
  schema,
  from,
  run = runPrisma,
  log = console.log,
  lockDir = join(REPO_ROOT, 'node_modules', '.digimart-prisma-generate.lock'),
  force = process.env.PRISMA_GENERATE_FORCE === '1',
  lockOptions,
}) {
  return withLock(
    lockDir,
    () => {
      const { generated, version } = locateClient(from);
      const stamp = stampFor(readFileSync(resolve(from, schema), 'utf8'), version);
      const stampFile = join(generated, '.digimart-stamp');
      const fresh =
        !force &&
        existsSync(join(generated, 'index.js')) &&
        existsSync(stampFile) &&
        readFileSync(stampFile, 'utf8').trim() === stamp;
      if (fresh) {
        log('Prisma client is already up to date; nothing to generate.');
        return 0;
      }
      const status = run(schema, from);
      if (status === 0) {
        mkdirSync(generated, { recursive: true });
        writeFileSync(stampFile, `${stamp}\n`);
      }
      return status;
    },
    lockOptions,
  );
}
