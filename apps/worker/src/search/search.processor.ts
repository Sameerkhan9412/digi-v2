import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { DEFAULT_JOB_OPTIONS, JOB_NAMES, QUEUE_NAMES } from '@digimart/shared';
import { MeiliClient } from '@digimart/shared/server';
import { type Job, Queue, UnrecoverableError, Worker } from 'bullmq';
import { reportJobFailure } from '../common/report-failure';
import { ENV, type WorkerEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { RedisConnection } from '../redis/redis-connection';
import { SearchIndexer } from './search-indexer';

/**
 * Runs the search indexer on a schedule (ADR-0020): an incremental sync every minute, a
 * reconcile every night, and a full reindex on demand (`pnpm --filter @digimart/worker
 * search:reindex`). Does nothing unless MEILI_HOST is set.
 */
@Injectable()
export class SearchProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SearchProcessor.name);
  private worker?: Worker;
  private queue?: Queue;
  private indexer?: SearchIndexer;

  constructor(
    @Inject(ENV) private readonly env: WorkerEnv,
    private readonly redis: RedisConnection,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    if (!this.env.MEILI_HOST) {
      this.logger.log('MEILI_HOST is not set: search indexing is off (PostgreSQL search in use)');
      return;
    }
    this.indexer = new SearchIndexer(
      this.prisma,
      new MeiliClient({
        host: this.env.MEILI_HOST,
        apiKey: this.env.MEILI_API_KEY,
        timeoutMs: 30_000,
      }),
      this.redis.client,
    );
    this.queue = new Queue(QUEUE_NAMES.SEARCH, {
      connection: this.redis.client,
      defaultJobOptions: DEFAULT_JOB_OPTIONS,
    });
    this.worker = new Worker(QUEUE_NAMES.SEARCH, (job: Job) => this.handle(job.name), {
      connection: this.redis.client,
      concurrency: 1,
    });
    this.worker.on('failed', (job, error) => {
      this.logger.error(
        { jobId: job?.id, name: job?.name, err: error.message },
        'Search job failed',
      );
      reportJobFailure(QUEUE_NAMES.SEARCH, job, error);
    });
    this.worker.on('error', (error) => this.logger.warn(`Search worker error: ${error.message}`));

    const queue = this.queue;
    void Promise.all([
      queue.upsertJobScheduler(
        'search-sync',
        { pattern: this.env.SEARCH_SYNC_CRON },
        { name: JOB_NAMES.SEARCH_SYNC, data: {}, opts: { attempts: 1 } },
      ),
      queue.upsertJobScheduler(
        'search-reconcile',
        { pattern: this.env.SEARCH_RECONCILE_CRON },
        { name: JOB_NAMES.SEARCH_RECONCILE, data: {} },
      ),
    ])
      .then(() => this.logger.log('Search indexing scheduled'))
      .catch((error: Error) =>
        this.logger.warn(`Could not schedule search indexing: ${error.message}`),
      );
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }

  async handle(name: string): Promise<unknown> {
    if (!this.indexer) throw new UnrecoverableError('Search indexing is not configured');
    switch (name) {
      case JOB_NAMES.SEARCH_SYNC: {
        const report = await this.indexer.sync();
        if (report.indexed || report.removed) this.logger.log(report, 'Search index synced');
        return report;
      }
      case JOB_NAMES.SEARCH_RECONCILE: {
        const report = await this.indexer.reconcile();
        this.logger.log(report, 'Search index reconciled');
        return report;
      }
      case JOB_NAMES.SEARCH_REINDEX: {
        const report = await this.indexer.reindex();
        this.logger.log(report, 'Search index rebuilt');
        return report;
      }
      default:
        throw new UnrecoverableError(`Unknown job "${name}"`);
    }
  }
}
