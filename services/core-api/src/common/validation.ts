import { ArgumentMetadata, Injectable, PipeTransform } from '@nestjs/common';
import type { ZodSchema } from 'zod';
import { WeftException } from './weft-error';

/**
 * Zod validation pipe. Every request body is parsed through a schema from
 * `@weft/validation-schemas` (or the module-local schema when the contract
 * names one not shipped in the shared package). Failures produce the WEFT
 * envelope with `WEFT-DATA-001`.
 */
@Injectable()
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodSchema<T>) {}

  transform(value: unknown, _metadata: ArgumentMetadata): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw WeftException.invalid('Request validation failed', 'WEFT-DATA-001', {
        issues: result.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          code: issue.code,
          message: issue.message,
        })),
      });
    }
    return result.data;
  }
}

/** Validates a value directly and throws the WEFT envelope on failure. */
export function parseOrThrow<T>(schema: ZodSchema<T>, value: unknown, message = 'Request validation failed'): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw WeftException.invalid(message, 'WEFT-DATA-001', {
      issues: result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        code: issue.code,
        message: issue.message,
      })),
    });
  }
  return result.data;
}
