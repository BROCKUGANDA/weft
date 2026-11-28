/**
 * Client-side error reporting hook. Console-first; forwards to a Sentry-style
 * SDK only when NEXT_PUBLIC_TELEMETRY_DSN is configured. Never logs tokens,
 * credentials or payload bodies — correlation ids are the join key.
 */

import type { WeftApiError } from './api/client';

export interface TelemetryContext {
  correlationId?: string;
  route?: string;
  group?: string;
}

type Reporter = (error: unknown, context: TelemetryContext) => void;

let reporter: Reporter | null = null;

async function loadSentry(): Promise<Reporter | null> {
  const dsn = process.env.NEXT_PUBLIC_TELEMETRY_DSN;
  if (!dsn) return null;
  try {
    // Dynamic, optional dependency: the console stays fully functional when
    // the SDK is absent. The import specifier is intentionally guarded.
    const mod = await import(/* webpackIgnore: true */ './telemetry-sink.optional');
    const sink = mod.createReporter(dsn);
    return (error: unknown, context: TelemetryContext) =>
      sink.captureException(error, context as unknown as Record<string, unknown>);
  } catch {
    return null;
  }
}

void loadSentry().then((r) => {
  reporter = r;
});

export function captureError(error: unknown, context: TelemetryContext = {}): void {
  const summary =
    error instanceof Error
      ? { name: error.name, message: error.message }
      : { name: 'Unknown', message: String(error) };
  // Always available locally; correlation ids let support join client errors to
  // server audit entries without shipping user data.
  console.error('[weft-studio]', summary.name, summary.message, context.correlationId ?? '');
  try {
    reporter?.(error, context);
  } catch {
    // Reporting must never break the app (repo rule 9).
  }
}

export function describeApiError(error: unknown): string {
  if (error instanceof Error && 'code' in error) {
    const apiError = error as WeftApiError;
    const recovery = apiError.recovery ? ` ${apiError.recovery}` : '';
    return `${apiError.message}${recovery}`;
  }
  if (error instanceof Error) return error.message;
  return String(error);
}
