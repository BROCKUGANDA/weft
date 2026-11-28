import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { logger } from './logger';
import { redactSecrets } from './logger';
import { describeThrown, WeftException } from './weft-error';

/**
 * Global exception filter producing the canonical WEFT error envelope:
 * `{ error: { code, message, severity, correlationId, occurredAt, retryable, recovery?, details? } }`
 */
@Catch()
export class WeftExceptionFilter implements ExceptionFilter {
  private readonly log = logger;

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<{ correlationId?: string; method?: string; url?: string }>();
    const correlationId = request?.correlationId ?? 'req_unassigned';

    const { status, code, message } = describeThrown(exception);
    const payload =
      exception instanceof WeftException
        ? exception.toPayload(correlationId)
        : {
            code,
            severity: status >= 500 ? 'critical' : 'error',
            message,
            correlationId,
            occurredAt: new Date().toISOString(),
            retryable: status >= 500 || status === 429,
            ...(status >= 500 ? { recovery: 'Retry with backoff; if persistent, contact the platform operator' } : {}),
          } as const;

    if (status >= 500) {
      this.log.error({ err: exception, method: request?.method, url: request?.url, code }, 'Unhandled failure');
    } else {
      this.log.warn({ code, method: request?.method, url: request?.url }, 'Request rejected');
    }

    if (typeof response.status === 'function' && typeof response.json === 'function') {
      response.status(status).json({ error: redactSecrets(payload) });
    }
  }
}
