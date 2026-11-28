import type { Request, Response, NextFunction } from 'express';
import { ulid } from './ulid';

const WEFT_ID_PATTERN = /^[a-z]{2,8}_[0-9A-HJKMNP-TV-Z]{26}$/;

/**
 * Correlation-id middleware: propagates a valid incoming `x-correlation-id`
 * or mints a canonical `req_…` id, and echoes it on every response.
 */
export function correlationMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-correlation-id');
  const correlationId = incoming && WEFT_ID_PATTERN.test(incoming) ? incoming : `req_${ulid()}`;
  (req as Request & { correlationId: string }).correlationId = correlationId;
  res.setHeader('x-correlation-id', correlationId);
  next();
}

/** Reads the correlation id attached by the middleware. */
export function correlationIdOf(req: Request): string {
  return (req as Request & { correlationId?: string }).correlationId ?? `req_${ulid()}`;
}
