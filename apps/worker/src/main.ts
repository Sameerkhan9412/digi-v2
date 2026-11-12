// Must be first: error tracking hooks into modules as they load.
import './instrument';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { EnvValidationError, loadDotEnv } from '@digimart/shared';
import { Logger } from 'nestjs-pino';
import { ENV, loadWorkerEnv, type WorkerEnv } from './config/env';
import { WorkerModule } from './worker.module';

async function bootstrap(): Promise<void> {
  loadDotEnv();
  loadWorkerEnv(); // fail fast with a readable message before Nest starts

  const app = await NestFactory.create(WorkerModule, { bufferLogs: true, abortOnError: false });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks(); // close BullMQ workers gracefully on SIGTERM (finish in-flight jobs)

  const env = app.get<WorkerEnv>(ENV);
  await app.listen(env.WORKER_PORT, '0.0.0.0');
}

bootstrap().catch((error: unknown) => {
  if (error instanceof EnvValidationError) {
    console.error(error.message);
  } else {
    console.error('Worker failed to start', error);
  }
  process.exit(1);
});
