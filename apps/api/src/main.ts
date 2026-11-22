import './load-env'; // must be first
import { buildOpenApi, configureApp } from './bootstrap';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { env } from './common/env';

async function main() {
  const app = await NestFactory.create(AppModule, { bufferLogs: false });
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.enableCors({
    origin: env.corsOrigins.length ? env.corsOrigins : true,
    credentials: true,
    exposedHeaders: ['Content-Disposition'],
  });
  app.enableShutdownHooks();
  configureApp(app);

  const doc = buildOpenApi(app);
  SwaggerModule.setup('docs', app, doc, { jsonDocumentUrl: 'docs-json', swaggerOptions: { persistAuthorization: true } });

  await app.listen(env.port, '0.0.0.0');
  const log = new Logger('Bootstrap');
  log.log(`API     http://localhost:${env.port}/api/v1`);
  log.log(`Swagger http://localhost:${env.port}/docs`);
}

void main();
