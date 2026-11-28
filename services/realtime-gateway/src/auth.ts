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

/** Accepts a well-formed non-empty bearer token; real deployments replace this. */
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
