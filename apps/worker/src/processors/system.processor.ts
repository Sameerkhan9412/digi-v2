import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { JOB_NAMES, QUEUE_NAMES } from '@digimart/shared';
import { type Job, UnrecoverableError, Worker } from 'bullmq';
import { ENV, type WorkerEnv } from '../config/env';
import { RedisConnection } from '../redis/redis-connection';
import { reportJobFailure } from '../common/report-failure';

export interface PingResult {
  pong: true;
  receivedAt: string;
}

/**
 * Handles the `system` queue. Phase 0 only has `system.ping`, used by smoke tests to prove
 * the API → Redis → worker path. Real queues (email, leads, notifications) follow the same shape.
 */
export function processSystemJob(job: Pick<Job, 'name'>): Promise<PingResult> {
  switch (job.name) {
    case JOB_NAMES.SYSTEM_PING:
      return Promise.resolve({ pong: true, receivedAt: new Date().toISOString() });
    default:
      // Unknown job names will never succeed: do not burn retries on them.
      return Promise.reject(new UnrecoverableError(`Unknown job "${job.name}"`));
  }
}

@Injectable()
export class SystemProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SystemProcessor.name);
  private worker?: Worker;

  constructor(
    @Inject(ENV) private readonly env: WorkerEnv,
    private readonly redis: RedisConnection,
  ) {}

  onModuleInit(): void {
    this.worker = new Worker(QUEUE_NAMES.SYSTEM, processSystemJob, {
      connection: this.redis.client,
      concurrency: this.env.WORKER_CONCURRENCY,
    });
    this.worker.on('failed', (job, error) => {
      this.logger.error({ jobId: job?.id, name: job?.name, err: error }, 'Job failed');
    });
    this.worker.on('failed', (job, error) => reportJobFailure(QUEUE_NAMES.SYSTEM, job, error));
    this.worker.on('error', (error) => {
      this.logger.warn(`Worker error: ${error.message}`);
    });
    this.logger.log(`Listening on queue "${QUEUE_NAMES.SYSTEM}"`);
  }

  isRunning(): boolean {
    return this.worker?.isRunning() ?? false;
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }
}
