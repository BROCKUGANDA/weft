/** Structured errors for tool execution. Codes are canonical WEFT error codes. */
import type { ErrorCode } from '@weft/shared-types';

export class ToolExecutionError extends Error {
  readonly code: ErrorCode;
  readonly retryable: boolean;
  readonly details?: Record<string, unknown>;

  constructor(code: ErrorCode, message: string, options: { retryable?: boolean; details?: Record<string, unknown> } = {}) {
    super(message);
    this.name = 'ToolExecutionError';
    this.code = code;
    this.retryable = options.retryable ?? false;
    this.details = options.details;
  }
}
