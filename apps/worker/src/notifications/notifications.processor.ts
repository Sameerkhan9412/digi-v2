import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { JOB_NAMES, type NotificationJob, NOTIFICATION_TYPES, QUEUE_NAMES } from '@digimart/shared';
import { type Job, UnrecoverableError, Worker } from 'bullmq';
import { ENV, type WorkerEnv } from '../config/env';
import { RedisConnection } from '../redis/redis-connection';
import { NotificationDispatcher } from './dispatcher';
import { reportJobFailure } from '../common/report-failure';

export function assertNotificationJob(data: unknown): NotificationJob {
  const job = data as Partial<NotificationJob> | null;
  if (
    !job ||
    typeof job.title !== 'string' ||
    typeof job.body !== 'string' ||
    !NOTIFICATION_TYPES.includes(job.type as NotificationJob['type']) ||
    (!job.userId && !job.email)
  ) {
    throw new UnrecoverableError('Malformed notification job');
  }
  return job as NotificationJob;
}

/** Consumes the `notifications` queue (retries with backoff come from the API's job options). */
@Injectable()
export class NotificationsProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsProcessor.name);
  private worker?: Worker;

  constructor(
    @Inject(ENV) private readonly env: WorkerEnv,
    private readonly redis: RedisConnection,
    private readonly dispatcher: NotificationDispatcher,
  ) {}

  onModuleInit(): void {
    this.worker = new Worker(
      QUEUE_NAMES.NOTIFICATIONS,
      async (job: Job) => {
        if (job.name !== JOB_NAMES.NOTIFICATION_DISPATCH)
          throw new UnrecoverableError(`Unknown job "${job.name}"`);
        return this.dispatcher.dispatch(assertNotificationJob(job.data), {
          isRetry: job.attemptsMade > 0,
        });
      },
      { connection: this.redis.client, concurrency: this.env.WORKER_CONCURRENCY },
    );
    this.worker.on('failed', (job, error) =>
      this.logger.error(
        { jobId: job?.id, attempt: job?.attemptsMade, err: error.message },
        'Notification job failed',
      ),
    );
    this.worker.on('failed', (job, error) =>
      reportJobFailure(QUEUE_NAMES.NOTIFICATIONS, job, error),
    );
    this.worker.on('error', (error) =>
      this.logger.warn(`Notifications worker error: ${error.message}`),
    );
    this.logger.log(`Listening on queue "${QUEUE_NAMES.NOTIFICATIONS}"`);
  }

  isRunning(): boolean {
    return this.worker?.isRunning() ?? false;
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }
}
