/**
 * Writes the OpenAPI spec to packages/api-client/openapi.json without connecting to
 * PostgreSQL or Redis (Nest "preview" mode skips provider instantiation).
 * CI regenerates it and fails if the committed spec is stale.
 */
import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { buildOpenApiDocument, configureRouting } from './bootstrap';

async function main(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    preview: true,
    logger: false,
    abortOnError: false,
  });
  configureRouting(app);
  const document = buildOpenApiDocument(app);

  const target = resolve(__dirname, '../../../packages/api-client/openapi.json');
  writeFileSync(target, `${JSON.stringify(document, null, 2)}\n`);
  console.warn(`OpenAPI spec written to ${target}`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
