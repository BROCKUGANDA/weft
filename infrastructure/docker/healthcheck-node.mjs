#!/usr/bin/env node
/**
 * Liveness probe for WEFT Node.js containers.
 *
 * Any HTTP response (including 4xx/5xx on an unknown path) proves the process
 * is accepting connections. Readiness is intentionally not checked here: the
 * application's /api/v1/platform/health endpoint owns dependency readiness.
 */
const url = process.env.WEFT_HEALTH_URL || 'http://127.0.0.1:4000/api/v1/platform/health';

try {
  const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
  process.exit(response.status ? 0 : 1);
} catch {
  process.exit(1);
}
