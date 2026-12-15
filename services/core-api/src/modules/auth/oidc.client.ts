import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { WeftException } from '../../common/weft-error';

export interface OidcProfile {
  subject: string;
  email: string;
  displayName: string;
}

export interface OidcClient {
  readonly mode: 'dev' | 'oidc';
  /** Exchanges an authorization code (or dev identity) for a verified profile. */
  exchangeAuthorizationCode(input: { code?: string; redirectUri?: string; email?: string; displayName?: string }): Promise<OidcProfile>;
}

/**
 * In-memory / development identity provider. Deterministic subject per email
 * so tests and local runs behave identically. Never used in production
 * (`WEFT_OIDC_ISSUER` presence switches the real client).
 */
@Injectable()
export class DevOidcClient implements OidcClient {
  readonly mode = 'dev' as const;

  async exchangeAuthorizationCode(input: { email?: string; displayName?: string }): Promise<OidcProfile> {
    const email = (input.email ?? '').toLowerCase();
    if (!email || !email.includes('@')) {
      throw WeftException.invalid('dev sign-in requires a valid email', 'WEFT-DATA-001');
    }
    return {
      subject: `dev-${createHash('sha256').update(email).digest('hex').slice(0, 24)}`,
      email,
      displayName: input.displayName ?? email.split('@')[0]!,
    };
  }
}

export interface DiscoveredOidcEndpoints {
  tokenEndpoint: string;
  jwksUri: string;
  issuer: string;
}

/**
 * Production OIDC client (authorization-code flow) using `jose` for ID-token
 * verification against the provider's JWKS. Configuration comes from
 * `WEFT_OIDC_ISSUER`, `WEFT_OIDC_CLIENT_ID`, `WEFT_OIDC_CLIENT_SECRET`.
 */
@Injectable()
export class JoseOidcClient implements OidcClient {
  readonly mode = 'oidc' as const;
  private endpoints?: DiscoveredOidcEndpoints;

  constructor(
    private readonly issuer = process.env.WEFT_OIDC_ISSUER!,
    private readonly clientId = process.env.WEFT_OIDC_CLIENT_ID!,
    private readonly clientSecret = process.env.WEFT_OIDC_CLIENT_SECRET!,
  ) {}

  async discover(): Promise<DiscoveredOidcEndpoints> {
    if (this.endpoints) return this.endpoints;
    const response = await fetch(`${this.issuer.replace(/\/$/, '')}/.well-known/openid-configuration`);
    if (!response.ok) {
      throw WeftException.conflict('OIDC discovery failed', 'WEFT-AUTH-001');
    }
    const document = (await response.json()) as {
      token_endpoint?: string;
      jwks_uri?: string;
      issuer?: string;
    };
    if (!document.token_endpoint || !document.jwks_uri || !document.issuer) {
      throw WeftException.conflict('OIDC discovery document is incomplete', 'WEFT-AUTH-001');
    }
    this.endpoints = {
      tokenEndpoint: document.token_endpoint,
      jwksUri: document.jwks_uri,
      issuer: document.issuer,
    };
    return this.endpoints;
  }

  async exchangeAuthorizationCode(input: { code?: string; redirectUri?: string }): Promise<OidcProfile> {
    // Redirect URIs are allow-listed (`WEFT_OIDC_REDIRECT_URIS`, comma list):
    // an unlisted URI is rejected before any code leaves the browser flow.
    if (input.redirectUri) {
      const allowed = (process.env.WEFT_OIDC_REDIRECT_URIS ?? '')
        .split(',')
        .map((uri) => uri.trim())
        .filter(Boolean);
      if (allowed.length > 0 && !allowed.includes(input.redirectUri)) {
        throw WeftException.unauthorized('OIDC redirect_uri is not allow-listed', 'WEFT-AUTH-001');
      }
    }
    const { tokenEndpoint } = await this.discover();
    if (!input.code) {
      throw WeftException.invalid('OIDC sign-in requires an authorization code', 'WEFT-DATA-001');
    }
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code: input.code,
      redirect_uri: input.redirectUri ?? '',
      client_id: this.clientId,
      client_secret: this.clientSecret,
    });
    const response = await fetch(tokenEndpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!response.ok) {
      throw WeftException.conflict('OIDC token exchange failed', 'WEFT-AUTH-001');
    }
    const tokens = (await response.json()) as { id_token?: string };
    if (!tokens.id_token) {
      throw WeftException.conflict('OIDC provider returned no id_token', 'WEFT-AUTH-001');
    }
    return this.verifyIdToken(tokens.id_token);
  }

  /** Verifies the ID token signature, issuer and audience with `jose`. */
  async verifyIdToken(idToken: string): Promise<OidcProfile> {
    const { createRemoteJWKSet, jwtVerify } = await import('jose');
    const { jwksUri, issuer } = await this.discover();
    const JWKS = createRemoteJWKSet(new URL(jwksUri));
    const { payload } = await jwtVerify(idToken, JWKS, {
      issuer,
      audience: process.env.WEFT_OIDC_AUDIENCE ?? this.clientId,
    });
    const subject = payload.sub;
    const email = payload.email;
    if (!subject || !email) {
      throw WeftException.conflict('OIDC id_token lacks subject or email claim', 'WEFT-AUTH-001');
    }
    return {
      subject,
      email: String(email).toLowerCase(),
      displayName: String(payload.name ?? String(email).split('@')[0]!),
    };
  }
}

export function createOidcClient(): OidcClient {
  // Dev auth is opt-in, never the silent default: it requires the explicit
  // `WEFT_DEV_AUTH=true` flag and is refused outright in production.
  if (process.env.WEFT_DEV_AUTH === 'true') {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('WEFT_DEV_AUTH must not be enabled in production');
    }
    return new DevOidcClient();
  }
  if (process.env.WEFT_OIDC_ISSUER) {
    return new JoseOidcClient();
  }
  throw new Error('WEFT_OIDC_ISSUER or WEFT_DEV_AUTH=true is required');
}
