import { Injectable } from '@nestjs/common';
import { SignJWT, jwtVerify } from 'jose';
import { WeftException } from './weft-error';

export interface AccessTokenClaims {
  userId: string;
  sessionId: string;
  email: string;
  displayName: string;
  expired?: boolean;
}

/**
 * Signs and verifies the short-lived access token. The secret comes from
 * `WEFT_JWT_SECRET` (required for the postgres driver); tokens never carry
 * secrets and are never logged (pino redaction covers `authorization`).
 */
@Injectable()
export class TokenService {
  private readonly secret = new TextEncoder().encode(
    process.env.WEFT_JWT_SECRET ?? 'weft-development-secret-do-not-use-in-production',
  );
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
          const { payload } = await jwtVerify(token, this.secret, {
            issuer: 'weft-core-api',
            ignoreExpiration: true,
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

  /** Ensures the guard never fails silently at boot when a real secret is required. */
  static assertConfigured(): void {
    if (!process.env.WEFT_JWT_SECRET && process.env.DATA_DRIVER === 'postgres') {
      throw WeftException.internal('WEFT_JWT_SECRET must be set when DATA_DRIVER=postgres');
    }
  }
}
