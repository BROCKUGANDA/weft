/**
 * Sandbox rules for tool calls.
 *
 * No tool ever receives a shell, arbitrary SQL or unrestricted network access.
 * Egress is allow-listed by host, payloads are size-capped, and duration is
 * bounded. These rules are enforced in the executor, not left to tool authors.
 */

export interface EgressPolicy {
  allowedHosts: string[];
  maxResponseBytes: number;
  maxDurationMs: number;
  allowRedirects: boolean;
}

export const DEFAULT_EGRESS_POLICY: EgressPolicy = {
  allowedHosts: [],
  maxResponseBytes: 2 * 1024 * 1024,
  maxDurationMs: 30_000,
  allowRedirects: false,
};

/** True when a URL's host is permitted by the policy. */
export function isHostAllowed(url: string, policy: EgressPolicy = DEFAULT_EGRESS_POLICY): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  return policy.allowedHosts.some(
    (host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`),
  );
}

/** Rejects input that looks like an attempt to smuggle a credential or shell command. */
export function scanForForbiddenInput(input: Record<string, unknown>): string | null {
  const forbiddenKeys = [
    'shell',
    'command',
    'cmd',
    'password',
    'secret',
    'apiKey',
    'accessToken',
    'privateKey',
    'credential',
  ];
  for (const [key, value] of Object.entries(input)) {
    if (forbiddenKeys.some((forbidden) => key.toLowerCase() === forbidden.toLowerCase())) {
      return `Input field ${key} is not permitted in a sandboxed tool call`;
    }
    if (typeof value === 'string' && /(?:^|[;&|`])\s*(?:rm\s+-rf|curl\s|wget\s|sh\s|\/bin\/)/i.test(value)) {
      return `Input field ${key} contains a forbidden shell fragment`;
    }
  }
  return null;
}

/** Redacts known secret patterns from tool output before it reaches an agent. */
export function redactOutput(text: string): string {
  return text
    .replace(/sk-[A-Za-z0-9_-]{16,}/g, '[redacted:api-key]')
    .replace(/Bearer\s+[A-Za-z0-9._-]{10,}/gi, 'Bearer [redacted]')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[redacted:private-key]');
}
