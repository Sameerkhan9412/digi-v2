import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { type EmailOtpJob, JOB_NAMES, QUEUE_NAMES } from '@digimart/shared';
import { type Job, UnrecoverableError, Worker } from 'bullmq';
import { ENV, type WorkerEnv } from '../config/env';
import { RedisConnection } from '../redis/redis-connection';
import { MailerService } from './mailer.service';
import { otpEmail, type RenderedEmail } from './templates';
import { reportJobFailure } from '../common/report-failure';

export function renderEmailJob(
  job: Pick<Job, 'name' | 'data'>,
  webUrl: string,
): { to: string; email: RenderedEmail } {
  switch (job.name) {
    case JOB_NAMES.EMAIL_OTP: {
      const data = job.data as EmailOtpJob;
      if (!data?.to || !/^\d{6}$/.test(data.code ?? '')) {
        throw new UnrecoverableError('Malformed email.otp job');
      }
      return {
        to: data.to,
        email: otpEmail({ code: data.code, expiresInMinutes: data.expiresInMinutes, webUrl }),
      };
    }
    default:
      throw new UnrecoverableError(`Unknown email job "${job.name}"`);
  }
}

/** Consumes the `email` queue. Retries with backoff come from the job options set by the API. */
@Injectable()
export class EmailProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmailProcessor.name);
  private worker?: Worker;

  constructor(
    @Inject(ENV) private readonly env: WorkerEnv,
    private readonly redis: RedisConnection,
    private readonly mailer: MailerService,
  ) {}

  onModuleInit(): void {
    this.worker = new Worker(
      QUEUE_NAMES.EMAIL,
      async (job) => {
        const { to, email } = renderEmailJob(job, this.env.WEB_URL);
        await this.mailer.send(to, email);
      },
      { connection: this.redis.client, concurrency: this.env.WORKER_CONCURRENCY },
    );
    // Never log job data: OTP jobs carry a live code.
    this.worker.on('failed', (job, error) =>
      this.logger.error(
        { jobId: job?.id, name: job?.name, attempt: job?.attemptsMade, err: error.message },
        'Email job failed',
      ),
    );
    this.worker.on('failed', (job, error) => reportJobFailure(QUEUE_NAMES.EMAIL, job, error));
    this.worker.on('error', (error) => this.logger.warn(`Email worker error: ${error.message}`));
    this.logger.log(`Listening on queue "${QUEUE_NAMES.EMAIL}"`);
  }

  isRunning(): boolean {
    return this.worker?.isRunning() ?? false;
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }
}
