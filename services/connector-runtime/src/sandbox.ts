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

/**
 * True when a URL's host is permitted by the policy. Scheme rule: `https:`
 * only, except plain `http:` to a loopback host (local test fixtures).
 */
export function isHostAllowed(url: string, policy: EgressPolicy = DEFAULT_EGRESS_POLICY): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const loopback = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '::1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) return false;
  return policy.allowedHosts.some(
    (host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`),
  );
}

const FORBIDDEN_KEYS = [
  'shell',
  'command',
  'cmd',
  'password',
  'secret',
  'apikey',
  'accesstoken',
  'privatekey',
  'credential',
];

/**
 * Rejects input that looks like an attempt to smuggle a credential or shell
 * command. Recurses into nested objects and arrays — a forbidden key or
 * shell fragment at any depth rejects the whole input.
 */
export function scanForForbiddenInput(input: Record<string, unknown>): string | null {
  const visit = (value: unknown, path: string): string | null => {
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const hit = visit(value[i], `${path}[${i}]`);
        if (hit) return hit;
      }
      return null;
    }
    if (value !== null && typeof value === 'object') {
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        if (FORBIDDEN_KEYS.includes(key.toLowerCase())) {
          return `Input field ${path}.${key} is not permitted in a sandboxed tool call`;
        }
        const hit = visit(child, `${path}.${key}`);
        if (hit) return hit;
      }
      return null;
    }
    if (typeof value === 'string' && /(?:^|[;&|`])\s*(?:rm\s+-rf|curl\s|wget\s|sh\s|\/bin\/)/i.test(value)) {
      return `Input field ${path} contains a forbidden shell fragment`;
    }
    return null;
  };
  return visit(input, '$');
}

/** Redacts known secret patterns from tool output before it reaches an agent. */
export function redactOutput(text: string): string {
  return text
    .replace(/sk-[A-Za-z0-9_-]{16,}/g, '[redacted:api-key]')
    .replace(/Bearer\s+[A-Za-z0-9._-]{10,}/gi, 'Bearer [redacted]')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[redacted:private-key]');
}
