import { Global, Inject, Injectable, Logger, Module, type OnModuleDestroy } from '@nestjs/common';
import { DEFAULT_JOB_OPTIONS, type EmailOtpJob, JOB_NAMES, QUEUE_NAMES } from '@digimart/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { type ApiEnv, ENV } from '../config/env';
import { BullJobsQueue, JobsQueue } from './jobs.queue';

/**
 * Producer for the `email` queue. The worker renders and sends. Abstract so tests can
 * swap in a fake (`overrideProvider(MailQueue)`).
 */
export abstract class MailQueue {
  abstract sendOtp(job: EmailOtpJob): Promise<void>;
}

@Injectable()
export class BullMailQueue extends MailQueue implements OnModuleDestroy {
  private readonly logger = new Logger(BullMailQueue.name);
  private readonly connection: Redis;
  private readonly queue: Queue;

  constructor(@Inject(ENV) env: ApiEnv) {
    super();
    // Fail fast when Redis is down instead of hanging the request (offline queue disabled).
    this.connection = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableOfflineQueue: false,
    });
    this.connection.on('error', () => undefined); // logged by RedisService already
    this.queue = new Queue(QUEUE_NAMES.EMAIL, {
      connection: this.connection,
      defaultJobOptions: DEFAULT_JOB_OPTIONS,
    });
    this.queue.on('error', (error) => this.logger.warn(`email queue error: ${error.message}`));
  }

  async sendOtp(job: EmailOtpJob): Promise<void> {
    await this.queue.add(JOB_NAMES.EMAIL_OTP, job, {
      // The payload holds a live code: keep it in Redis no longer than needed.
      removeOnComplete: true,
      removeOnFail: { age: 3600 },
      attempts: 3,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close();
    if (this.connection.status !== 'end') await this.connection.quit().catch(() => undefined);
  }
}

@Global()
@Module({
  providers: [
    { provide: MailQueue, useClass: BullMailQueue },
    { provide: JobsQueue, useClass: BullJobsQueue },
  ],
  exports: [MailQueue, JobsQueue],
})
export class QueueModule {}
