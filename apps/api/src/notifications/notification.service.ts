import { Injectable, Logger } from '@nestjs/common';
import { JOB_NAMES, type NotificationJob, QUEUE_NAMES } from '@digimart/shared';
import { JobsQueue } from '../queue/jobs.queue';

/**
 * The single entry point for notifying people (brief: "All sending goes through a
 * NotificationService that queues jobs for the worker"). The worker applies preferences and
 * fans out to channels: email, in-app, push (Later) and WhatsApp (disabled by flag).
 *
 * A failed enqueue never fails the business action (the enquiry or quotation is already
 * saved); it is logged and the job is lost. Phase 2 adds an outbox table if that ever matters.
 */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(private readonly jobs: JobsQueue) {}

  async notify(job: NotificationJob): Promise<void> {
    if (!job.userId && !job.email) return;
    try {
      await this.jobs.enqueue(QUEUE_NAMES.NOTIFICATIONS, JOB_NAMES.NOTIFICATION_DISPATCH, job);
    } catch (error) {
      this.logger.error(
        { err: error, type: job.type, userId: job.userId },
        'Could not queue notification',
      );
    }
  }

  async notifyMany(jobs: NotificationJob[]): Promise<void> {
    await Promise.all(jobs.map((job) => this.notify(job)));
  }
}
