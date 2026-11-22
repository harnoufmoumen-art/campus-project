/**
 * Writes apps/api/openapi.json without starting the HTTP server
 * (still needs Postgres + Redis reachable because modules connect on init).
 * Used to generate packages/api-client:  npm run openapi -w @campus/api && npm run api-client:generate
 */
import './load-env';
import { buildOpenApi, configureApp } from './bootstrap';
import { NestFactory } from '@nestjs/core';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppModule } from './app.module';

async function run() {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  configureApp(app);
  await app.init();
  const out = join(__dirname, '..', 'openapi.json');
  writeFileSync(out, JSON.stringify(buildOpenApi(app), null, 2));
  console.log(`OpenAPI written to ${out}`);
  await app.close();
  process.exit(0);
}

void run();
