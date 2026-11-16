import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  JOB_NAMES,
  type MediaDeleteJob,
  type ProductImagesImportJob,
  QUEUE_NAMES,
} from '@digimart/shared';
import { cloudinaryDestroy } from '@digimart/shared/server';
import { type Job, UnrecoverableError, Worker } from 'bullmq';
import { ENV, type WorkerEnv } from '../config/env';
import { RedisConnection } from '../redis/redis-connection';
import { reportJobFailure } from '../common/report-failure';
import { ProductImageImporter } from './product-images';

/**
 * Media jobs: deletes Cloudinary assets the API has released (removed images, deleted products)
 * and imports the photo links of a bulk upload (ADR-0025).
 */
@Injectable()
export class MediaProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MediaProcessor.name);
  private worker?: Worker;

  constructor(
    @Inject(ENV) private readonly env: WorkerEnv,
    private readonly redis: RedisConnection,
    private readonly images: ProductImageImporter,
  ) {}

  async handle(job: Pick<Job, 'name' | 'data'>, fetchImpl: typeof fetch = fetch): Promise<string> {
    if (job.name === JOB_NAMES.PRODUCT_IMAGES_IMPORT) {
      const result = await this.images.run(job.data as ProductImagesImportJob, fetchImpl);
      return `added ${result.added}, refused ${result.failed}`;
    }
    if (job.name !== JOB_NAMES.MEDIA_DELETE)
      throw new UnrecoverableError(`Unknown job "${job.name}"`);
    const data = job.data as Partial<MediaDeleteJob>;
    if (typeof data?.publicId !== 'string' || !data.publicId)
      throw new UnrecoverableError('Malformed media.delete job');
    const {
      CLOUDINARY_CLOUD_NAME: cloudName,
      CLOUDINARY_API_KEY: apiKey,
      CLOUDINARY_API_SECRET: apiSecret,
    } = this.env;
    if (!cloudName || !apiKey || !apiSecret)
      throw new UnrecoverableError('Cloudinary credentials are not configured');
    const result = await cloudinaryDestroy(
      { cloudName, apiKey, apiSecret },
      data.publicId,
      data.resourceType ?? 'image',
      fetchImpl,
    );
    // "not found" is success: the asset is already gone.
    if (result !== 'ok' && result !== 'not found')
      throw new Error(`Unexpected Cloudinary result "${result}"`);
    return result;
  }

  onModuleInit(): void {
    this.worker = new Worker(QUEUE_NAMES.MEDIA, (job) => this.handle(job), {
      connection: this.redis.client,
      concurrency: this.env.WORKER_CONCURRENCY,
    });
    this.worker.on('failed', (job, error) =>
      this.logger.error({ jobId: job?.id, err: error.message }, 'Media job failed'),
    );
    this.worker.on('failed', (job, error) => reportJobFailure(QUEUE_NAMES.MEDIA, job, error));
    this.worker.on('failed', (job) => {
      // Out of retries: say so, so the photos are not just missing without a word.
      if (
        job?.name === JOB_NAMES.PRODUCT_IMAGES_IMPORT &&
        job.attemptsMade >= (job.opts.attempts ?? 1)
      ) {
        void this.images.reportGiveUp(job.data as Partial<ProductImagesImportJob>);
      }
    });
    this.worker.on('error', (error) => this.logger.warn(`Media worker error: ${error.message}`));
  }

  isRunning(): boolean {
    return this.worker?.isRunning() ?? false;
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }
}
