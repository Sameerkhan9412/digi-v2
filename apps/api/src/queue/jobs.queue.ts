import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { DEFAULT_JOB_OPTIONS, type QueueName } from '@digimart/shared';
import { type JobsOptions, Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { type ApiEnv, ENV } from '../config/env';

/**
 * Generic producer for worker queues (notifications, media, leads). Abstract so e2e tests can
 * capture jobs instead of needing a running worker (`overrideProvider(JobsQueue)`).
 */
export abstract class JobsQueue {
  abstract enqueue<T extends object>(
    queue: QueueName,
    name: string,
    data: T,
    options?: JobsOptions,
  ): Promise<void>;
}

@Injectable()
export class BullJobsQueue extends JobsQueue implements OnModuleDestroy {
  private readonly logger = new Logger(BullJobsQueue.name);
  private readonly connection: Redis;
  private readonly queues = new Map<QueueName, Queue>();

  constructor(@Inject(ENV) env: ApiEnv) {
    super();
    // Fail fast when Redis is down instead of hanging the request.
    this.connection = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableOfflineQueue: false,
    });
    this.connection.on('error', () => undefined); // logged by RedisService already
  }

  private queue(name: QueueName): Queue {
    let queue = this.queues.get(name);
    if (!queue) {
      queue = new Queue(name, {
        connection: this.connection,
        defaultJobOptions: DEFAULT_JOB_OPTIONS,
      });
      queue.on('error', (error) => this.logger.warn(`${name} queue error: ${error.message}`));
      this.queues.set(name, queue);
    }
    return queue;
  }

  async enqueue<T extends object>(
    queue: QueueName,
    name: string,
    data: T,
    options?: JobsOptions,
  ): Promise<void> {
    await this.queue(queue).add(name, data, options);
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.queues.values()].map((queue) => queue.close()));
    if (this.connection.status !== 'end') await this.connection.quit().catch(() => undefined);
  }
}
