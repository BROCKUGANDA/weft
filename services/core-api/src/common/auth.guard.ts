import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { OrgRole } from '@weft/shared-types';
import { TokenService } from './token.service';
import { WeftException } from './weft-error';

export const ROLE_KEY = 'weft:required-role';
/** Marks a route as tenant-less (auth flows, /auth/me, platform routes). */
export const TENANTLESS_KEY = 'weft:tenantless';
/** Marks a route that accepts unauthenticated requests. */
export const PUBLIC_KEY = 'weft:public';

/** Declares the minimum organization role a caller must hold. `'any'` only requires authentication. */
export const RequireRoles = (role: 'owner' | 'admin' | 'operator' | 'reviewer' | 'viewer' | 'any') =>
  SetMetadata(ROLE_KEY, role);

export const Tenantless = () => SetMetadata(TENANTLESS_KEY, true);
export const Public = () => SetMetadata(PUBLIC_KEY, true);

export interface AuthContext {
  userId: string;
  sessionId: string;
  email: string;
  displayName: string;
}

const AUTH_REQUEST_KEY = 'weft.auth';

/** Verifies the bearer access token (JWT signed by `TokenService`). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly tokenService: TokenService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const header = request.headers?.authorization;
    if (!header || typeof header !== 'string' || !header.toLowerCase().startsWith('bearer ')) {
      throw WeftException.unauthorized();
    }
    const token = (header as string).slice(7).trim();
    const claims = await this.tokenService.verifyAccessToken(token);
    if (!claims) {
      throw WeftException.invalidToken();
    }
    if (claims.expired) {
      throw WeftException.expiredToken();
    }

    request[AUTH_REQUEST_KEY] = {
      userId: claims.userId,
      sessionId: claims.sessionId,
      email: claims.email,
      displayName: claims.displayName,
    } satisfies AuthContext;
    return true;
  }
}

/** Reads the authenticated principal attached by `AuthGuard`. */
export function authOf(request: unknown): AuthContext {
  const ctx = (request as Record<string, unknown>)[AUTH_REQUEST_KEY] as AuthContext | undefined;
  if (!ctx) {
    throw WeftException.unauthorized();
  }
  return ctx;
}

/** Role rank shared with `@weft/shared-types` ORG_ROLE_RANK semantics. */
const ROLE_RANK: Record<string, number> = { viewer: 0, reviewer: 1, operator: 2, admin: 3, owner: 4 };

export function roleSatisfies(userRole: string | undefined, required: string): boolean {
  if (required === 'any') return userRole !== undefined;
  if (!userRole) return false;
  return (ROLE_RANK[userRole] ?? -1) >= (ROLE_RANK[required] ?? Number.MAX_SAFE_INTEGER);
}

export type { OrgRole };
