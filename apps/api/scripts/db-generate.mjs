// Generates the Prisma client for the API, once and safely (see
// packages/config/scripts/prisma-generate.mjs: skips when up to date, never overlaps the
// worker's run).
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateClient } from '../../../packages/config/scripts/prisma-generate.mjs';

const from = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.exit(generateClient({ schema: 'prisma/schema.prisma', from }));
