import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { VersioningType } from '@nestjs/common';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { correlationMiddleware } from './common/correlation.middleware';
import { WeftExceptionFilter } from './common/weft-exception.filter';
import { logger } from './common/logger';
import { TokenService } from './common/token.service';
import { resolveDriverName } from './repositories/store';
import { REALTIME_GATEWAY } from './modules/runs/runner.token';
import type { CreatedGateway } from '@weft/realtime-gateway';

/**
 * WEFT Core API bootstrap.
 *
 * - global prefix `/api/v1` with URI versioning kept explicit for future v2
 * - correlation ids on every request/response
 * - canonical WEFT error envelopes via the global filter registered in AppModule
 * - graceful shutdown so in-flight durable operations are not abandoned
 */
async function bootstrap(): Promise<void> {
  // Fail closed before anything listens: a missing/short JWT secret (or the
  // old development default) aborts boot without printing any secret value.
  TokenService.assertConfigured();
  if (resolveDriverName() === 'memory' && process.env.NODE_ENV === 'production') {
    logger.warn(
      'DATA_DRIVER=memory in production: all state is in-process and lost on restart — configure DATA_DRIVER=postgres',
    );
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  app.setGlobalPrefix('api/v1');
  app.enableVersioning({ type: VersioningType.URI });
  app.use(correlationMiddleware);
  app.use(cookieParser());
  app.use(
    helmet({
      // JSON API only: no rendered HTML, so nothing may load from anywhere.
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  const corsOrigins = (
    process.env.WEFT_CORS_ORIGINS ??
    process.env.WEFT_CORS_ORIGIN ??
    (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3000')
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({
    origin: corsOrigins,
    // Credentialed CORS only for an explicit allow-list without a wildcard.
    credentials: corsOrigins.length > 0 && !corsOrigins.includes('*'),
  });
  // Request validation is performed by ZodValidationPipe on each route using
  // @weft/validation-schemas — a global class-validator pipe would be a second,
  // divergent validation authority and is intentionally not installed.
  // The filter instance is also registered through APP_FILTER; this explicit
  // registration makes bootstrapping in tests deterministic.
  app.useGlobalFilters(new WeftExceptionFilter());

  // In-process realtime gateway on the same HTTP server (/api/v1/stream).
  const gateway = app.get<CreatedGateway>(REALTIME_GATEWAY);
  await gateway.attach(app.getHttpServer() as never);

  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  logger.info({ port, prefix: 'api/v1' }, 'WEFT Core API ready');
}

bootstrap().catch((error: unknown) => {
  logger.fatal({ err: error }, 'WEFT Core API failed to start');
  process.exit(1);
});
