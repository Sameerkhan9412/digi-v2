/* eslint-disable no-console -- a command-line tool: stdout is its interface */
/**
 * Queues a full search reindex: `pnpm --filter @digimart/worker search:reindex`.
 * The running worker picks the job up, so this only needs REDIS_URL (ADR-0020).
 */
import { DEFAULT_JOB_OPTIONS, JOB_NAMES, QUEUE_NAMES } from '@digimart/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';

async function main(): Promise<void> {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error('REDIS_URL is not set');
  const connection = new Redis(url, { maxRetriesPerRequest: null });
  const queue = new Queue(QUEUE_NAMES.SEARCH, {
    connection,
    defaultJobOptions: DEFAULT_JOB_OPTIONS,
  });
  await queue.add(JOB_NAMES.SEARCH_REINDEX, {}, { attempts: 1 });
  console.log('Reindex queued. Watch the worker log for "Search index rebuilt".');
  await queue.close();
  connection.disconnect();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
