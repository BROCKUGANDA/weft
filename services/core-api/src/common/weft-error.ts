import { HttpException } from '@nestjs/common';
import { HTTP_STATUS_BY_CODE } from '@weft/shared-types';
import type { ErrorCode, WeftErrorPayload } from '@weft/shared-types';

/**
 * Default HTTP status for every WEFT error code. Canonical table lives in
 * `@weft/shared-types` (`ids.ts`); re-exported here for existing importers.
 */
export { HTTP_STATUS_BY_CODE };

const SEVERITY_BY_CODE: Record<string, WeftErrorPayload['severity']> = {
  'WEFT-POLICY-001': 'critical',
  'WEFT-PLATFORM-002': 'critical',
  'WEFT-PERM-001': 'error',
};

/**
 * The single typed server error. Every service throws this (or a Nest
 * HttpException, which the filter converts); controllers never format errors.
 */
export class WeftException extends Error {
  readonly code: ErrorCode;
  readonly severity: WeftErrorPayload['severity'];
  readonly retryable: boolean;
  readonly recovery?: string;
  readonly details?: Record<string, unknown>;
  readonly occurredAt: string;
  readonly status: number;

  constructor(options: {
    code: ErrorCode;
    message: string;
    severity?: WeftErrorPayload['severity'];
    retryable?: boolean;
    recovery?: string;
    details?: Record<string, unknown>;
    status?: number;
    cause?: unknown;
  }) {
    super(options.message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'WeftException';
    this.code = options.code;
    this.severity = options.severity ?? SEVERITY_BY_CODE[options.code] ?? 'error';
    this.retryable = options.retryable ?? false;
    this.recovery = options.recovery;
    this.details = options.details;
    this.occurredAt = new Date().toISOString();
    this.status = options.status ?? HTTP_STATUS_BY_CODE[options.code] ?? 400;
  }

  toPayload(correlationId: string): WeftErrorPayload {
    return {
      code: this.code,
      severity: this.severity,
      message: this.message,
      correlationId: correlationId as WeftErrorPayload['correlationId'],
      occurredAt: this.occurredAt,
      retryable: this.retryable,
      ...(this.recovery ? { recovery: this.recovery } : {}),
      ...(this.details ? { details: this.details } : {}),
    };
  }

  // ---------------------------------------------------------------- factories

  static unauthorized(
    message = 'Authentication required',
    code: ErrorCode = 'WEFT-AUTH-001',
    details?: Record<string, unknown>,
  ): WeftException {
    return new WeftException({
      code,
      message,
      retryable: false,
      recovery: 'Provide a valid Authorization: Bearer <access token> header',
      details,
    });
  }

  static invalidToken(message = 'Access token is invalid'): WeftException {
    return new WeftException({
      code: 'WEFT-AUTH-002',
      message,
      retryable: false,
      recovery: 'Sign in again through /auth/sessions',
    });
  }

  static expiredToken(message = 'Access token has expired'): WeftException {
    return new WeftException({
      code: 'WEFT-AUTH-003',
      message,
      retryable: true,
      recovery: 'Refresh the session through /auth/sessions/refresh',
    });
  }

  static crossTenant(message = 'Access to another organization is denied'): WeftException {
    return new WeftException({
      code: 'WEFT-PERM-001',
      message,
      severity: 'error',
      retryable: false,
      recovery: 'Request the resource within your own organization',
    });
  }

  static insufficientRole(message: string, requiredRole?: string): WeftException {
    return new WeftException({
      code: 'WEFT-PERM-002',
      message: requiredRole ? `${message} (requires ${requiredRole})` : message,
      retryable: false,
      recovery: requiredRole
        ? `Ask an organization admin for the ${requiredRole} role`
        : 'Ask an organization admin for a higher role',
    });
  }

  static notFound(message: string, code: ErrorCode = 'WEFT-DATA-002'): WeftException {
    return new WeftException({ code, message, retryable: false });
  }

  static conflict(
    message: string,
    code: ErrorCode,
    details?: Record<string, unknown>,
    recovery?: string,
  ): WeftException {
    return new WeftException({ code, message, retryable: false, details, recovery });
  }

  static invalid(message: string, code: ErrorCode = 'WEFT-DATA-001', details?: Record<string, unknown>): WeftException {
    return new WeftException({ code, message, retryable: false, details });
  }

  static policyBlocked(message: string, details?: Record<string, unknown>): WeftException {
    return new WeftException({
      code: 'WEFT-POLICY-001',
      message,
      severity: 'critical',
      retryable: false,
      details,
      recovery: 'An organization owner must release the emergency stop via /policies/emergency-stop/release',
    });
  }

  static rateLimited(message = 'Too many requests'): WeftException {
    return new WeftException({
      code: 'WEFT-INT-001',
      message,
      severity: 'warning',
      retryable: true,
      recovery: 'Retry after the rate-limit window elapses',
    });
  }

  static internal(message = 'Internal platform failure', cause?: unknown): WeftException {
    return new WeftException({ code: 'WEFT-PLATFORM-002', message, severity: 'critical', retryable: true, cause });
  }
}

/** Maps an arbitrary thrown value to (status, code, message). */
export function describeThrown(exception: unknown): { status: number; code: string; message: string } {
  if (exception instanceof WeftException) {
    return { status: exception.status, code: exception.code, message: exception.message };
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const body = exception.getResponse();
    const message =
      typeof body === 'string'
        ? body
        : typeof (body as { message?: unknown }).message === 'string'
          ? (body as { message: string }).message
          : exception.message;
    const code =
      status === 404 ? 'WEFT-DATA-002' : status === 401 ? 'WEFT-AUTH-001' : 'WEFT-PLATFORM-001';
    return { status, code, message };
  }
  if (exception instanceof Error) {
    return { status: 500, code: 'WEFT-PLATFORM-002', message: exception.message };
  }
  return { status: 500, code: 'WEFT-PLATFORM-002', message: 'Unknown failure' };
}
