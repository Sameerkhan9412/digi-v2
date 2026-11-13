// Generates the Prisma client for the worker.
//
// The schema belongs to the API (apps/api/prisma). Prisma looks for the nearest package.json
// beside the schema to find its own installation, so in the Docker build, where apps/api is not
// part of the pruned workspace, the Dockerfile copies the schema to apps/worker/prisma/ and this
// script prefers that copy. In the monorepo it uses the API's schema directly.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const local = 'prisma/schema.prisma';
const schema = existsSync(local) ? local : '../api/prisma/schema.prisma';

// shell: true so the pnpm-provided `prisma` shim also resolves on Windows.
const result = spawnSync('prisma', ['generate', '--schema', schema], {
  stdio: 'inherit',
  shell: true,
});
process.exit(result.status ?? 1);
