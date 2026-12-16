/**
 * The single HTTP client for WEFT Studio.
 *
 * Responsibilities:
 *  - correlation id per request (`X-Correlation-Id`) + auth bearer header
 *  - parses the canonical `ApiSuccess` / `ApiFailure` envelopes
 *  - validates the failure envelope against @weft/validation-schemas
 *  - retries idempotent requests only when the error is retryable or the
 *    network failed; never retries non-idempotent writes
 *  - demo mode (NEXT_PUBLIC_WEFT_DEMO_MODE=true) serves src/demo fixtures and
 *    is labeled everywhere it surfaces
 *  - reports connection health to the connectivity store
 */

import { errorResponseSchema } from '@weft/validation-schemas';
import type { ApiFailure, ApiSuccess, Paginated } from '@weft/shared-types';
import { connectivityStore } from '../connectivity';
import { demoRequest } from '../../demo';
import { buildPath } from './routes';
import type { ApiCall } from './routes';

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export interface ApiErrorShape {
  code: string;
  message: string;
  severity: string;
  correlationId: string;
  occurredAt: string;
  retryable: boolean;
  recovery?: string;
  details?: Record<string, unknown>;
}

export class WeftApiError extends Error {
  readonly code: string;
  readonly severity: string;
  readonly correlationId: string;
  readonly occurredAt: string;
  readonly retryable: boolean;
  readonly recovery?: string;
  readonly details?: Record<string, unknown>;
  readonly status: number;

  constructor(shape: ApiErrorShape, status: number) {
    super(shape.message);
    this.name = 'WeftApiError';
    this.code = shape.code;
    this.severity = shape.severity;
    this.correlationId = shape.correlationId;
    this.occurredAt = shape.occurredAt;
    this.retryable = shape.retryable;
    this.recovery = shape.recovery;
    this.details = shape.details;
    this.status = status;
  }
}

/** Raised when the API host cannot be reached at all (DNS, refused, offline). */
export class BackendUnavailableError extends Error {
  readonly correlationId: string;
  constructor(correlationId: string, cause?: unknown) {
    super(
      'The WEFT backend is unreachable. Check that the API gateway is running and that NEXT_PUBLIC_WEFT_API_BASE points at it.',
    );
    this.name = 'BackendUnavailableError';
    this.correlationId = correlationId;
    this.cause = cause;
  }
}

export function isBackendUnavailable(error: unknown): error is BackendUnavailableError {
  return error instanceof BackendUnavailableError;
}

export function isApiError(error: unknown): error is WeftApiError {
  return error instanceof WeftApiError;
}

// ---------------------------------------------------------------------------
// Auth token bridge (SessionProvider installs the current access token here)
// ---------------------------------------------------------------------------

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

function correlationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 26)}`;
  }
  return `req_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

// ---------------------------------------------------------------------------
// Core request
// ---------------------------------------------------------------------------

const RETRY_DELAYS_MS = [300, 900];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestOnce<T>(call: ApiCall, path: string, body: unknown, requestId: string): Promise<ApiSuccess<T>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Correlation-Id': requestId,
  };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  let payloadBody: string | undefined;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payloadBody = JSON.stringify(body);
  }

  const base = process.env.NEXT_PUBLIC_WEFT_API_BASE ?? '';
  const response = await fetch(`${base}${path}`, {
    method: call.method.toUpperCase(),
    headers,
    body: payloadBody,
    cache: 'no-store',
  });

  // Connectivity state is written by apiRequest's settle paths (success:
  // fixture-aware; failure: backend_unavailable). Writing 'connected' here
  // would race concurrent fixture-served requests and clobber the label.

  if (!response.ok) {
    const raw: unknown = await response.json().catch(() => undefined);
    const parsed = errorResponseSchema.safeParse(raw);
    if (parsed.success) {
      const failure: ApiFailure = parsed.data as unknown as ApiFailure;
      throw new WeftApiError(failure.error, response.status);
    }
    // Non-envelope failure (proxy page, gateway timeout, …).
    throw new WeftApiError(
      {
        code: 'WEFT-PLATFORM-002',
        message: `Request failed with HTTP ${response.status}`,
        severity: 'error',
        correlationId: requestId,
        occurredAt: new Date().toISOString(),
        retryable: response.status >= 500 || response.status === 429,
      },
      response.status,
    );
  }

  if (response.headers.get('X-Weft-Fixture') === 'demo') {
    connectivityStore.setFixtureMode(true);
  }
  return (await response.json()) as ApiSuccess<T>;
}

/** Executes a contract call; `requestId` is the client-side correlation id. */
export async function apiRequest<T>(call: ApiCall, body?: unknown): Promise<ApiSuccess<T>> {
  const path = buildPath(call.path, call.params, call.query);
  const requestId = correlationId();

  if (connectivityStore.get().demoMode) {
    const data = await demoRequest<T>(call.method, path, body);
    connectivityStore.setState('fixture');
    return { data, correlationId: 'demo_fixture' } as ApiSuccess<T>;
  }

  const idempotent = call.method === 'get' || call.method === 'put';
  let attempt = 0;
  for (;;) {
    try {
      const result = await requestOnce<T>(call, path, body, requestId);
      // Fixture-served responses (X-Weft-Fixture: demo) must keep the
      // 'fixture' state so the shell labels them 'Demo fixture' instead of
      // claiming a live API connection.
      connectivityStore.setState(connectivityStore.get().fixtureMode ? 'fixture' : 'connected');
      return result;
    } catch (error) {
      const networkFailed = error instanceof TypeError;
      if (networkFailed) connectivityStore.setState('backend_unavailable');
      const mayRetry =
        idempotent &&
        attempt < RETRY_DELAYS_MS.length &&
        (networkFailed || (error instanceof WeftApiError && error.retryable));
      if (!mayRetry) {
        if (networkFailed) throw new BackendUnavailableError(requestId, error);
        throw error;
      }
      await sleep(RETRY_DELAYS_MS[attempt] ?? 900);
      attempt += 1;
    }
  }
}

// ---------------------------------------------------------------------------
// Typed response helpers
// ---------------------------------------------------------------------------

/** Unwraps `ApiSuccess<T>` into `T`. */
export async function apiData<T>(call: ApiCall, body?: unknown): Promise<T> {
  const result = await apiRequest<T>(call, body);
  return result.data;
}

/** Returns a paginated envelope (data + page metadata).
 * The canonical paged() body is `{ data: items, page }` at the TOP level
 * (correlationId alongside) — there is no outer ApiSuccess wrapper to
 * unwrap, so apiData would strip `page` and hand back the bare array. */
export async function apiPage<T>(call: ApiCall, body?: unknown): Promise<Paginated<T>> {
  const body_ = await apiRequest<Paginated<T>>(call, body);
  const raw = body_ as unknown as Paginated<T>;
  // Defensive: also accept a double-wrapped envelope ({data:{data,page}}).
  if (!Array.isArray(raw.data) && raw.data && typeof raw.data === 'object' && 'data' in raw.data) {
    return raw.data as Paginated<T>;
  }
  return { data: raw.data, page: raw.page };
}

/** Raw payload bodies (run payload inspector) bypass the list envelopes. */
export async function apiRaw<T>(call: ApiCall): Promise<T> {
  return apiData<T>(call);
}
