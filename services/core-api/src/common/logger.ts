import pino from 'pino';

const REDACTED = '[redacted]';

/**
 * Structured logger with mandatory redaction of secret material.
 * No endpoint, guard or service may log through `console` — use this logger.
 */
export const logger = pino({
  level: process.env.WEFT_LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'warn' : 'info'),
  redact: {
    paths: [
      'authorization',
      'req.headers.authorization',
      'req.headers["x-organization-id"]',
      '*.authorization',
      'access_token',
      'accessToken',
      'refresh_token',
      'refreshToken',
      'id_token',
      'idToken',
      'secret',
      '*.secret',
      '*.credentialSecret',
      'password',
      '*.password',
      'api_key',
      'apiKey',
      '*.apiKey',
      'oauthCode',
      '*.oauthCode',
      'cookie',
      'req.headers.cookie',
    ],
    censor: REDACTED,
  },
  base: { service: 'weft-core-api' },
  timestamp: pino.stdTimeFunctions.isoTime,
});

/** Keys whose values are stripped from audit metadata and payloads before storage. */
const SECRET_KEY_PATTERN =
  /(secret|token|password|api[-_]?key|credential|authorization|cookie|private[-_]?key|bearer)/i;

/**
 * Redacts secret-looking keys from an arbitrary object tree.
 * Used by the audit service and payload services before anything is persisted.
 */
export function redactSecrets(value: unknown, depth = 0): unknown {
  if (depth > 8) return '[depth-limit]';
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => redactSecrets(item, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY_PATTERN.test(key)) {
        out[key] = REDACTED;
      } else {
        out[key] = redactSecrets(item, depth + 1);
      }
    }
    return out;
  }
  if (typeof value === 'string' && /^Bearer\s+/i.test(value)) return REDACTED;
  return value;
}

export type WeftLogger = typeof logger;
