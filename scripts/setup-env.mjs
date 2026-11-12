// Copies every apps/*/.env.example to .env when .env does not exist yet.
import { copyFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const appsDir = fileURLToPath(new URL('../apps/', import.meta.url));
for (const app of readdirSync(appsDir)) {
  const example = join(appsDir, app, '.env.example');
  const target = join(appsDir, app, '.env');
  if (existsSync(example) && !existsSync(target)) {
    copyFileSync(example, target);
    console.log(`created apps/${app}/.env from .env.example`);
  }
}
