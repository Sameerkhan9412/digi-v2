// Generates the Prisma client for the worker.
//
// The schema belongs to the API (apps/api/prisma). Prisma looks for the nearest package.json
// beside the schema to find its own installation, so in the Docker build, where apps/api is not
// part of the pruned workspace, the Dockerfile copies the schema to apps/worker/prisma/ and this
// script prefers that copy. In the monorepo it uses the API's schema directly.
//
// In the monorepo the API and the worker share one generated client, so the run goes through the
// shared helper: it skips when the client is up to date and never overlaps the API's own run
// (packages/config/scripts/prisma-generate.mjs). In the pruned Docker workspace the helper is
// still there, because packages/config is a dependency of both apps.
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateClient } from '../../../packages/config/scripts/prisma-generate.mjs';

const from = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const local = 'prisma/schema.prisma';
const schema = existsSync(resolve(from, local)) ? local : '../api/prisma/schema.prisma';

process.exit(generateClient({ schema, from }));
