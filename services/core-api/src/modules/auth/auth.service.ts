import { Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import { TokenService } from '../../common/token.service';
import { AuditService } from '../audit/audit.service';
import { OrganizationsService } from '../organizations/organizations.service';
import {
  hashToken,
  AuthRepository,
  type SessionRecord,
  type UserRecord,
} from './auth.repository';
import type { OidcProfile } from './oidc.client';

export interface SessionDto {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresAt: string;
  session: { id: string; userId: string; createdAt: string; expiresAt: string };
  user: { id: string; email: string; displayName: string };
}

export interface UserProfileDto {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
  memberships: Array<{ organizationId: string; role: string; organizationName: string }>;
}

const REFRESH_TTL_DAYS = 30;

/**
 * Session lifecycle: OIDC exchange → user upsert → default organization
 * bootstrap → refresh-token issue/rotation → revocation. Access tokens are
 * short-lived JWTs signed by `TokenService`; refresh tokens are opaque and
 * stored hashed. Tokens are never logged.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly repository: AuthRepository,
    private readonly tokenService: TokenService,
    private readonly organizations: OrganizationsService,
    private readonly audit: AuditService,
    @Inject('WEFT_OIDC_CLIENT') private readonly oidc: { exchangeAuthorizationCode(input: { code?: string; redirectUri?: string; email?: string; displayName?: string }): Promise<OidcProfile> },
  ) {}

  async createSession(
    input: { code?: string; redirectUri?: string; email?: string; displayName?: string },
    ip?: string,
    correlationId?: string,
  ): Promise<SessionDto> {
    const profile = await this.oidc.exchangeAuthorizationCode(input);
    const user = await this.upsertUser(profile);
    await this.ensureDefaultOrganization(user);

    const refreshToken = `wrt_${randomBytes(32).toString('base64url')}`;
    const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 86400_000).toISOString();
    const session: SessionRecord = {
      id: `ses_${ulid()}`,
      organizationId: '*',
      userId: user.id,
      refreshTokenHash: hashToken(refreshToken),
      createdAt: new Date().toISOString(),
      expiresAt,
      ...(ip ? { ip } : {}),
    };
    await this.repository.insertSession(session);
    const accessToken = await this.tokenService.signAccessToken({
      userId: user.id,
      sessionId: session.id,
      email: user.email,
      displayName: user.displayName,
    });

    await this.audit.append('*', {
      actorId: user.id,
      actorType: 'user',
      action: 'auth.session_created',
      targetType: 'session',
      targetId: session.id,
      outcome: 'success',
    }, correlationId);

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresAt,
      session: { id: session.id, userId: user.id, createdAt: session.createdAt, expiresAt },
      user: { id: user.id, email: user.email, displayName: user.displayName },
    };
  }

  async refreshSession(
    refreshToken: string,
    correlationId?: string,
  ): Promise<SessionDto> {
    const session = await this.repository.findSessionByTokenHash(hashToken(refreshToken));
    if (!session || session.revokedAt) {
      throw WeftException.unauthorized('Refresh token is invalid', 'WEFT-AUTH-001');
    }
    if (session.expiresAt < new Date().toISOString()) {
      throw WeftException.expiredToken('Refresh token has expired');
    }
    const user = await this.repository.findUserById(session.userId);
    if (!user) {
      throw WeftException.unauthorized('Session user no longer exists', 'WEFT-AUTH-001');
    }
    // Rotate: a refresh token is single-use; the old hash is replaced.
    const nextRefresh = `wrt_${randomBytes(32).toString('base64url')}`;
    await this.repository.patchSession(session.id, {
      refreshTokenHash: hashToken(nextRefresh),
      expiresAt: new Date(Date.now() + REFRESH_TTL_DAYS * 86400_000).toISOString(),
    });
    const accessToken = await this.tokenService.signAccessToken({
      userId: user.id,
      sessionId: session.id,
      email: user.email,
      displayName: user.displayName,
    });
    await this.audit.append('*', {
      actorId: user.id,
      actorType: 'user',
      action: 'auth.session_refreshed',
      targetType: 'session',
      targetId: session.id,
      outcome: 'success',
    }, correlationId);
    return {
      accessToken,
      refreshToken: nextRefresh,
      tokenType: 'Bearer',
      expiresAt: session.expiresAt,
      session: { id: session.id, userId: user.id, createdAt: session.createdAt, expiresAt: session.expiresAt },
      user: { id: user.id, email: user.email, displayName: user.displayName },
    };
  }

  async revokeSession(refreshToken: string, correlationId?: string): Promise<void> {
    const session = await this.repository.findSessionByTokenHash(hashToken(refreshToken));
    if (!session) {
      // Revocation is idempotent: an unknown token still yields success.
      return;
    }
    await this.repository.revokeSession(session.id);
    await this.audit.append('*', {
      actorId: session.userId,
      actorType: 'user',
      action: 'auth.session_revoked',
      targetType: 'session',
      targetId: session.id,
      outcome: 'success',
    }, correlationId);
  }

  async currentUser(userId: string): Promise<UserProfileDto> {
    const user = await this.repository.findUserById(userId);
    if (!user) {
      throw WeftException.notFound('User not found', 'WEFT-AUTH-001');
    }
    const memberships = await this.organizations.membershipsOf(userId);
    const orgs = await Promise.all(
      memberships.map(async (m) => ({
        organizationId: m.organizationId,
        role: m.role,
        organizationName: (await this.organizations.get(m.organizationId)).name,
      })),
    );
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      createdAt: user.createdAt,
      memberships: orgs,
    };
  }

  private async upsertUser(profile: OidcProfile): Promise<UserRecord> {
    const existing = await this.repository.findUserBySubject(profile.subject);
    const now = new Date().toISOString();
    if (existing) {
      const updated: UserRecord = {
        ...existing,
        email: profile.email,
        displayName: profile.displayName,
        lastLoginAt: now,
      };
      return this.repository.upsertUser(updated);
    }
    // Reuse an account with the same email (e.g. provider switch) before creating a new one.
    const byEmail = await this.repository.findUserByEmail(profile.email);
    if (byEmail) {
      const updated: UserRecord = {
        ...byEmail,
        externalSubject: profile.subject,
        displayName: profile.displayName,
        lastLoginAt: now,
      };
      return this.repository.upsertUser(updated);
    }
    const user: UserRecord = {
      id: `usr_${ulid()}`,
      organizationId: '*',
      email: profile.email,
      displayName: profile.displayName,
      externalSubject: profile.subject,
      createdAt: now,
      lastLoginAt: now,
    };
    return this.repository.upsertUser(user);
  }

  /** First sign-in without any membership ⇒ bootstrap a personal organization with owner role. */
  private async ensureDefaultOrganization(user: UserRecord): Promise<void> {
    const memberships = await this.organizations.membershipsOf(user.id);
    if (memberships.length > 0) return;
    await this.organizations.create(user.id, {
      name: `${user.displayName}'s organization`,
    });
  }
}
