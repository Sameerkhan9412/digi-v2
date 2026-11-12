import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { DEFAULT_JOB_OPTIONS, JOB_NAMES, type LeadMatchJob, QUEUE_NAMES } from '@digimart/shared';
import { type Job, Queue, UnrecoverableError, Worker } from 'bullmq';
import { ENV, type WorkerEnv } from '../config/env';
import { RedisConnection } from '../redis/redis-connection';
import { LeadMatcher } from './lead-matcher';
import { reportJobFailure } from '../common/report-failure';

const SCHEDULER_ID = 'daily-buy-lead-digest';

/**
 * Lead matching (ADR-0016). `leads.match` runs when a buy lead goes live: matching sellers are
 * ranked and paid plans are emailed at once. `leads.match-digest` runs daily (one BullMQ job
 * scheduler across replicas): response rates are refreshed and pending digests sent.
 */
@Injectable()
export class LeadsProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LeadsProcessor.name);
  private worker?: Worker;
  private queue?: Queue;

  constructor(
    @Inject(ENV) private readonly env: WorkerEnv,
    private readonly redis: RedisConnection,
    private readonly matcher: LeadMatcher,
  ) {}

  onModuleInit(): void {
    this.queue = new Queue(QUEUE_NAMES.LEADS, {
      connection: this.redis.client,
      defaultJobOptions: DEFAULT_JOB_OPTIONS,
    });
    this.worker = new Worker(
      QUEUE_NAMES.LEADS,
      async (job: Job) => {
        if (job.name === JOB_NAMES.LEADS_MATCH) {
          const { requirementId } = job.data as LeadMatchJob;
          if (!requirementId) throw new UnrecoverableError('requirementId missing');
          return this.matcher.match(requirementId);
        }
        if (job.name === JOB_NAMES.LEADS_MATCH_DIGEST)
          return this.runDigest(new Date(job.timestamp));
        throw new UnrecoverableError(`Unknown job "${job.name}"`);
      },
      { connection: this.redis.client, concurrency: 4 },
    );
    this.worker.on('failed', (job, error) =>
      this.logger.error({ jobId: job?.id, err: error.message }, 'Leads job failed'),
    );
    this.worker.on('failed', (job, error) => reportJobFailure(QUEUE_NAMES.LEADS, job, error));
    this.worker.on('error', (error) => this.logger.warn(`Leads worker error: ${error.message}`));
    // Not awaited: with Redis down the call waits for the connection, and the worker must still
    // boot (and report "not ready") instead of hanging. It completes once Redis is reachable.
    void this.queue
      .upsertJobScheduler(
        SCHEDULER_ID,
        { pattern: this.env.DIGEST_CRON, tz: 'Asia/Kolkata' },
        { name: JOB_NAMES.LEADS_MATCH_DIGEST, data: {} },
      )
      .then(() => this.logger.log('Buy-lead digest scheduled'))
      .catch((error: Error) =>
        this.logger.warn(`Could not schedule the buy-lead digest: ${error.message}`),
      );
    this.logger.log(
      `Listening on queue "${QUEUE_NAMES.LEADS}" (digest: ${this.env.DIGEST_CRON} IST)`,
    );
  }

  /** Daily: refresh response rates (used to rank matches), then send pending digests. */
  async runDigest(at: Date): Promise<{ companies: number; leads: number; sent: number }> {
    const rates = await this.matcher.updateResponseRates().catch((error: Error) => {
      this.logger.warn(`Response rates not refreshed: ${error.message}`);
      return 0;
    });
    this.logger.log({ companies: rates }, 'Response rates refreshed');
    return this.matcher.sendDigests(at);
  }

  isRunning(): boolean {
    return this.worker?.isRunning() ?? false;
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}
