import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { logger } from './logger';

export interface AccessTokenClaims {
  userId: string;
  sessionId: string;
  email: string;
  displayName: string;
  expired?: boolean;
}

const FORBIDDEN_DEV_SECRET = 'weft-development-secret-do-not-use-in-production';

let ephemeralTestSecret: string | null = null;

/**
 * Resolves the JWT signing secret fail-closed. `WEFT_JWT_SECRET` is required
 * (min 32 chars, never the old development default) in every environment
 * except `NODE_ENV==='test'`, where an ephemeral per-process secret is
 * generated once so unit/e2e suites can sign and verify without a configured
 * secret. The thrown message never contains a secret value.
 */
export function resolveJwtSecret(): string {
  const configured = process.env.WEFT_JWT_SECRET;
  if (configured && configured.length >= 32 && configured !== FORBIDDEN_DEV_SECRET) {
    return configured;
  }
  if (process.env.NODE_ENV === 'test') {
    if (!ephemeralTestSecret) {
      ephemeralTestSecret = randomBytes(32).toString('hex');
      logger.warn('WEFT_JWT_SECRET unset in test mode; using an ephemeral per-process secret');
    }
    return ephemeralTestSecret;
  }
  throw new Error('WEFT_JWT_SECRET is required (min 32 chars)');
}

/** True when a real (non-ephemeral) JWT secret is configured. Used by health. */
export function jwtSecretConfigured(): boolean {
  const configured = process.env.WEFT_JWT_SECRET;
  return Boolean(configured && configured.length >= 32 && configured !== FORBIDDEN_DEV_SECRET);
}

/**
 * Signs and verifies the short-lived access token. The secret comes from
 * `WEFT_JWT_SECRET` (required, min 32 chars; see `resolveJwtSecret`); tokens
 * never carry secrets and are never logged (pino redaction covers
 * `authorization`).
 */
@Injectable()
export class TokenService {
  private get secret(): Uint8Array {
    return new TextEncoder().encode(resolveJwtSecret());
  }

  private readonly ttlSeconds = Number(process.env.WEFT_ACCESS_TOKEN_TTL_SECONDS ?? 900);

  async signAccessToken(claims: Omit<AccessTokenClaims, 'expired'>): Promise<string> {
    return new SignJWT({
      email: claims.email,
      displayName: claims.displayName,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(claims.userId)
      .setJti(claims.sessionId)
      .setIssuedAt()
      .setIssuer('weft-core-api')
      .setExpirationTime(`${this.ttlSeconds}s`)
      .sign(this.secret);
  }

  /** Returns the claims, or `null` when verification fails. Sets `expired` for stale-but-valid signatures. */
  async verifyAccessToken(token: string): Promise<AccessTokenClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.secret, { issuer: 'weft-core-api' });
      const userId = payload.sub;
      const sessionId = payload.jti;
      if (!userId || !sessionId) return null;
      return {
        userId,
        sessionId,
        email: String(payload.email ?? ''),
        displayName: String(payload.displayName ?? ''),
      };
    } catch (error) {
      if (error instanceof Error && error.name === 'JWTExpired') {
        try {
          // jose 5 has no `ignoreExpiration` option; pinning `currentDate`
          // to the epoch keeps signature + issuer verification while making
          // the (already past) `exp` claim compare as not-yet-expired.
          const { payload } = await jwtVerify(token, this.secret, {
            issuer: 'weft-core-api',
            currentDate: new Date(0),
          });
          if (!payload.sub || !payload.jti) return null;
          return {
            userId: payload.sub,
            sessionId: payload.jti,
            email: String(payload.email ?? ''),
            displayName: String(payload.displayName ?? ''),
            expired: true,
          };
        } catch {
          return null;
        }
      }
      return null;
    }
  }

  ttlMs(): number {
    return this.ttlSeconds * 1000;
  }

  /**
   * Fail-closed boot gate: throws (without printing any secret value) unless
   * a real `WEFT_JWT_SECRET` is configured. Called first in `bootstrap()`;
   * in test mode `resolveJwtSecret` yields the ephemeral secret instead.
   */
  static assertConfigured(): void {
    resolveJwtSecret();
  }
}
