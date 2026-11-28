/**
 * Optional telemetry sink.
 *
 * This module is imported dynamically by `lib/telemetry.ts` only when
 * `NEXT_PUBLIC_TELEMETRY_DSN` is configured. It never sends payload bodies,
 * tokens or secrets — only error codes and correlation ids.
 */

export interface Reporter {
  captureException(error: unknown, context: Record<string, unknown>): void;
}

interface SentryLike {
  init(options: { dsn: string }): void;
  captureException(error: unknown, context: Record<string, unknown>): void;
}

declare global {
  interface Window {
    Sentry?: SentryLike;
  }
}

export function createReporter(dsn: string): Reporter {
  if (typeof window === 'undefined' || !window.Sentry) {
    return { captureException: () => undefined };
  }
  window.Sentry.init({ dsn });
  return {
    captureException: (error, context) => window.Sentry?.captureException(error, context),
  };
}
