import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { STORE, type TenantStore } from '../../repositories/store.symbol';

export interface UserRecord {
  id: string;
  organizationId: string;
  email: string;
  displayName: string;
  externalSubject: string;
  createdAt: string;
  lastLoginAt: string;
}

export interface SessionRecord {
  id: string;
  organizationId: string;
  userId: string;
  refreshTokenHash: string;
  createdAt: string;
  expiresAt: string;
  revokedAt?: string;
  ip?: string;
}

/** Hashes a refresh token for at-rest storage. Raw tokens are never persisted. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  async findUserBySubject(subject: string): Promise<UserRecord | null> {
    const rows = await this.store.list<UserRecord>('users', {
      organizationId: '*',
      filters: { externalSubject: subject },
      limit: 1,
    });
    return rows[0] ?? null;
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const rows = await this.store.list<UserRecord>('users', {
      organizationId: '*',
      filters: { email },
      limit: 1,
    });
    return rows[0] ?? null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    return this.store.get<UserRecord>('users', id);
  }

  async upsertUser(record: UserRecord): Promise<UserRecord> {
    await this.store.put('users', record);
    return record;
  }

  async insertSession(record: SessionRecord): Promise<SessionRecord> {
    await this.store.put('sessions', record);
    return record;
  }

  async findSessionByTokenHash(hash: string): Promise<SessionRecord | null> {
    const rows = await this.store.list<SessionRecord>('sessions', {
      organizationId: '*',
      filters: { refreshTokenHash: hash },
      limit: 1,
    });
    return rows[0] ?? null;
  }

  async findSessionById(id: string): Promise<SessionRecord | null> {
    return this.store.get<SessionRecord>('sessions', id);
  }

  async patchSession(id: string, patch: Partial<SessionRecord>): Promise<void> {
    // Sessions are global records (no tenant); the wildcard scope patches any session.
    await this.store.patch('sessions', id, '*', patch as Record<string, unknown>);
  }

  async revokeSession(id: string): Promise<void> {
    await this.patchSession(id, { revokedAt: new Date().toISOString() });
  }
}
