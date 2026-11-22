import { INestApplication, ValidationError, ValidationPipe, VersioningType } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Errors } from './common/errors/app.exception';

/** Flatten class-validator errors into { "media.0.key": ["isString"], ... } */
function flatten(errors: ValidationError[], parent = ''): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const e of errors) {
    const path = parent ? `${parent}.${e.property}` : e.property;
    if (e.constraints) out[path] = Object.keys(e.constraints);
    if (e.children?.length) Object.assign(out, flatten(e.children, path));
  }
  return out;
}

export function configureApp(app: INestApplication) {
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => Errors.validation({ fields: flatten(errors) }),
    }),
  );
}

export function buildOpenApi(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Campus Maintenance API')
    .setDescription(
      'REST API for the web dashboard and the mobile app. All routes are under /api/v1. ' +
        'Send `Accept-Language: ar|fr|en` to get localized errors and `*Localized` / `*Label` fields. ' +
        'Real-time updates: Socket.IO namespace `/realtime` with `auth: { token }`.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .addGlobalParameters({ name: 'Accept-Language', in: 'header', required: false, schema: { type: 'string', enum: ['ar', 'fr', 'en'] } })
    .build();
  return SwaggerModule.createDocument(app, config, { operationIdFactory: (controller, method) => `${controller.replace(/Controller$/, '')}_${method}` });
}
