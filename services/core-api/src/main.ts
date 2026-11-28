import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { BadRequestException, ValidationPipe, VersioningType } from '@nestjs/common';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { correlationMiddleware } from './common/correlation.middleware';
import { WeftExceptionFilter } from './common/weft-exception.filter';
import { logger } from './common/logger';

/**
 * WEFT Core API bootstrap.
 *
 * - global prefix `/api/v1` with URI versioning kept explicit for future v2
 * - correlation ids on every request/response
 * - canonical WEFT error envelopes via the global filter registered in AppModule
 * - graceful shutdown so in-flight durable operations are not abandoned
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  app.setGlobalPrefix('api/v1');
  app.enableVersioning({ type: VersioningType.URI });
  app.use(correlationMiddleware);
  app.use(cookieParser());
  app.use(
    helmet({
      contentSecurityPolicy: false, // API only; no rendered HTML
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.enableCors({
    origin: (process.env.WEFT_CORS_ORIGIN ?? 'http://localhost:3000').split(','),
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: false,
      exceptionFactory: (errors) =>
        new BadRequestException(
          errors.map((error) => ({ property: error.property, constraints: error.constraints })),
        ),
    }),
  );
  // The filter instance is also registered through APP_FILTER; this explicit
  // registration makes bootstrapping in tests deterministic.
  app.useGlobalFilters(new WeftExceptionFilter());

  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  logger.info({ port, prefix: 'api/v1' }, 'WEFT Core API ready');
}

bootstrap().catch((error: unknown) => {
  logger.fatal({ err: error }, 'WEFT Core API failed to start');
  process.exit(1);
});
