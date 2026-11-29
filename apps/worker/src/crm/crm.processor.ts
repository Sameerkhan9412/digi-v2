import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { DEFAULT_JOB_OPTIONS, JOB_NAMES, QUEUE_NAMES } from '@digimart/shared';
import { type Job, Queue, UnrecoverableError, Worker } from 'bullmq';
import { reportJobFailure } from '../common/report-failure';
import { ENV, type WorkerEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { RedisConnection } from '../redis/redis-connection';
import { CrmCollector } from './collector';
import { CrmEngine } from './engine';

/**
 * Smart TeleCRM jobs (ADR-0028). A short tick collects new customer facts from the marketplace
 * tables and scores the pending events; a daily run applies inactivity deductions. Switched off
 * unless CRM_ENABLED=true, so deploying the code changes nothing until the business approves.
 */
@Injectable()
export class CrmProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CrmProcessor.name);
  private worker?: Worker;
  private queue?: Queue;
  private readonly collector: CrmCollector;
  private readonly engine: CrmEngine;

  constructor(
    @Inject(ENV) private readonly env: WorkerEnv,
    private readonly redis: RedisConnection,
    prisma: PrismaService,
  ) {
    this.collector = new CrmCollector(prisma);
    this.engine = new CrmEngine(prisma);
  }

  onModuleInit(): void {
    if (!this.env.CRM_ENABLED) {
      this.logger.log('Smart TeleCRM is switched off (CRM_ENABLED=false)');
      return;
    }
    this.queue = new Queue(QUEUE_NAMES.CRM, {
      connection: this.redis.client,
      defaultJobOptions: DEFAULT_JOB_OPTIONS,
    });
    this.worker = new Worker(
      QUEUE_NAMES.CRM,
      async (job: Job) => {
        switch (job.name) {
          case JOB_NAMES.CRM_TICK:
            return this.tick();
          case JOB_NAMES.CRM_DAILY:
            return this.engine.runDaily(new Date());
          case JOB_NAMES.CRM_HISTORICAL_SYNC: {
            const found = await this.collector.collectHistorical(new Date());
            return { found, ...(await this.drain()) };
          }
          default:
            throw new UnrecoverableError(`Unknown job "${job.name}"`);
        }
      },
      // One at a time: events are scored in time order.
      { connection: this.redis.client, concurrency: 1 },
    );
    this.worker.on('failed', (job, error) =>
      this.logger.error({ jobId: job?.id, name: job?.name, err: error.message }, 'CRM job failed'),
    );
    this.worker.on('failed', (job, error) => reportJobFailure(QUEUE_NAMES.CRM, job, error));
    this.worker.on('error', (error) => this.logger.warn(`CRM worker error: ${error.message}`));

    void Promise.all([
      this.queue.upsertJobScheduler(
        'crm-tick',
        { every: this.env.CRM_TICK_SECONDS * 1000 },
        { name: JOB_NAMES.CRM_TICK, data: {} },
      ),
      this.queue.upsertJobScheduler(
        'crm-daily',
        { pattern: this.env.CRM_DAILY_CRON, tz: 'Asia/Kolkata' },
        { name: JOB_NAMES.CRM_DAILY, data: {} },
      ),
    ])
      .then(() =>
        this.logger.log(`CRM tick every ${this.env.CRM_TICK_SECONDS}s, daily run scheduled`),
      )
      .catch((error: Error) => this.logger.warn(`Could not schedule CRM jobs: ${error.message}`));
  }

  async tick(): Promise<{ collected: number; processed: number; skipped: number; failed: number }> {
    const collected = await this.collector.collect(new Date());
    return { collected, ...(await this.drain()) };
  }

  /** Scores pending events in batches until none are left (bounded). */
  private async drain() {
    const total = { processed: 0, skipped: 0, failed: 0 };
    for (let round = 0; round < 50; round += 1) {
      const batch = await this.engine.processPending(200);
      total.processed += batch.processed;
      total.skipped += batch.skipped;
      total.failed += batch.failed;
      if (batch.processed + batch.skipped + batch.failed === 0) break;
    }
    return total;
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}
