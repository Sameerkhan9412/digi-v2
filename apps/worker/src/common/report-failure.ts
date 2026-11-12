import * as Sentry from '@sentry/node';
import { type Job, UnrecoverableError } from 'bullmq';

/**
 * Sends a job failure to Sentry (ADR-0013), but only when it is final: after the last retry,
 * or for errors marked unrecoverable. Transient failures that a retry fixes stay in the logs.
 * Job data is never attached: it can hold OTP codes, emails and phone numbers.
 */
export function reportJobFailure(queue: string, job: Job | undefined, error: Error): void {
  const attempts = job?.opts.attempts ?? 1;
  const final = !job || job.attemptsMade >= attempts || error instanceof UnrecoverableError;
  if (!final) return;
  Sentry.withScope((scope) => {
    scope.setTag('queue', queue);
    if (job) {
      scope.setTag('job', job.name);
      scope.setContext('job', { id: job.id, name: job.name, attemptsMade: job.attemptsMade });
    }
    Sentry.captureException(error);
  });
}
