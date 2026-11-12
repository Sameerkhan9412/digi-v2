import { JOB_NAMES } from '@digimart/shared';
import { UnrecoverableError } from 'bullmq';
import { loadWorkerEnv } from '../config/env';
import { processSystemJob } from './system.processor';

describe('processSystemJob', () => {
  it('answers system.ping', async () => {
    await expect(processSystemJob({ name: JOB_NAMES.SYSTEM_PING })).resolves.toEqual({
      pong: true,
      receivedAt: expect.any(String),
    });
  });

  it('fails unknown jobs without retrying', async () => {
    await expect(processSystemJob({ name: 'nope' })).rejects.toBeInstanceOf(UnrecoverableError);
  });
});

describe('loadWorkerEnv', () => {
  it('requires REDIS_URL and SMTP_URL and applies defaults', () => {
    expect(() => loadWorkerEnv({})).toThrow(/REDIS_URL/);
    expect(() => loadWorkerEnv({ REDIS_URL: 'redis://localhost:6379' })).toThrow(/SMTP_URL/);
    expect(
      loadWorkerEnv({
        REDIS_URL: 'redis://localhost:6379',
        SMTP_URL: 'smtp://localhost:1025',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
      }),
    ).toMatchObject({
      WORKER_PORT: 4001,
      WORKER_CONCURRENCY: 5,
    });
  });
});
