// Must be first: error tracking hooks into modules as they load.
import './instrument';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { EnvValidationError, loadDotEnv } from '@digimart/shared';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { RedisIoAdapter } from './realtime/redis-io.adapter';
import { type ApiEnv, ENV, loadApiEnv } from './config/env';

async function bootstrap(): Promise<void> {
  loadDotEnv();
  loadApiEnv(); // fail fast with a readable message before Nest starts

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    bodyParser: false,
    // Keeps the exact request bytes for webhook signatures (Razorpay, ADR-0014).
    rawBody: true,
    abortOnError: false,
  });
  const env = app.get<ApiEnv>(ENV);
  configureApp(app, env);
  app.useWebSocketAdapter(new RedisIoAdapter(app, env));

  await app.listen(env.PORT, '0.0.0.0');
}

bootstrap().catch((error: unknown) => {
  if (error instanceof EnvValidationError) {
    console.error(error.message);
  } else {
    console.error('API failed to start', error);
  }
  process.exit(1);
});
