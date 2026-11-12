import * as Sentry from '@sentry/node';
import { type Job, UnrecoverableError } from 'bullmq';
import { reportJobFailure } from './report-failure';

jest.mock('@sentry/node', () => ({
  captureException: jest.fn(),
  withScope: (fn: (scope: unknown) => void) => fn({ setTag: jest.fn(), setContext: jest.fn() }),
}));

const job = (attemptsMade: number, attempts = 5) =>
  ({
    id: '1',
    name: 'notification.dispatch',
    attemptsMade,
    opts: { attempts },
    data: { email: 'a@b.c' },
  }) as unknown as Job;

describe('reportJobFailure', () => {
  beforeEach(() => jest.mocked(Sentry.captureException).mockClear());

  it('stays quiet while retries remain', () => {
    reportJobFailure('notifications', job(2), new Error('SMTP timeout'));
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('reports the final attempt and unrecoverable errors', () => {
    reportJobFailure('notifications', job(5), new Error('SMTP down'));
    reportJobFailure('media', job(1), new UnrecoverableError('Cloudinary not configured'));
    expect(Sentry.captureException).toHaveBeenCalledTimes(2);
  });
});
