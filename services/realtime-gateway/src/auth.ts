/**
 * Connection authentication hook.
 *
 * `authenticate` receives the upgrade request material and returns the
 * authorized principal, or null. Unauthorized sockets are rejected with the
 * WEFT error frame (`WEFT-AUTH-001`) before any event is delivered.
 */

import type { ServerFrame } from '@weft/event-protocol';

export interface SocketAuthInput {
  /** `token` query parameter or `Authorization: Bearer …` header. */
  token?: string;
  headers: Record<string, string | string[] | undefined>;
  path?: string;
}

export interface Principal {
  userId: string;
  organizationId: string;
  /** Workspaces the principal may observe; empty list = no restriction. */
  workspaceIds: string[];
}

export type AuthenticateFn = (input: SocketAuthInput) => Promise<Principal | null> | Principal | null;

export const UNAUTHORIZED_FRAME: ServerFrame = {
  kind: 'error',
  code: 'WEFT-AUTH-001',
  message: 'Unauthorized: a valid session token is required to subscribe',
  retryable: false,
};

/**
 * Builds an authenticator from the `WEFT_GATEWAY_TOKEN_PRINCIPALS` JSON env
 * value: a map of bearer token → Principal, for the standalone gateway
 * server. Throws on malformed JSON (fail loud at boot, never silently open).
 */
export function createEnvTokenAuthenticator(json: string): AuthenticateFn {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(json) as Record<string, unknown>;
  } catch {
    throw new Error('WEFT_GATEWAY_TOKEN_PRINCIPALS is not valid JSON');
  }
  const principals = new Map<string, Principal>();
  for (const [token, value] of Object.entries(parsed)) {
    const record = value as Partial<Principal> | null;
    if (
      record &&
      typeof record.userId === 'string' &&
      typeof record.organizationId === 'string' &&
      Array.isArray(record.workspaceIds)
    ) {
      principals.set(token, {
        userId: record.userId,
        organizationId: record.organizationId,
        workspaceIds: record.workspaceIds.filter((w): w is string => typeof w === 'string'),
      });
    }
  }
  return (input) => {
    const token = extractToken(input);
    return token ? principals.get(token) ?? null : null;
  };
}

/**
 * Accepts a well-formed non-empty bearer token; dev/test only — it grants a
 * shared anonymous principal and must never be a deployment default.
 *
 * @deprecated dev-only test seam; production wiring must supply a real
 * `authenticate` (core JWT verification or `createEnvTokenAuthenticator`).
 */
export function acceptAnyNonEmptyToken(input: SocketAuthInput): Principal | null {
  if (!input.token || input.token.length < 8) return null;
  return {
    userId: 'anonymous',
    organizationId: 'org_unknown',
    workspaceIds: [],
  };
}

export function extractToken(input: SocketAuthInput): string | undefined {
  if (input.token) return input.token;
  const header = input.headers['authorization'];
  if (typeof header === 'string' && header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7);
  }
  return undefined;
}
