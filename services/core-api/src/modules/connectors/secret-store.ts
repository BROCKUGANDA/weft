import { Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { logger } from '../../common/logger';
import { resolveJwtSecret } from '../../common/token.service';

export interface SecretRef {
  organizationId: string;
  connectorId: string;
  key?: string;
}

/**
 * Credential storage boundary. Secrets are written once, never read back
 * through any endpoint — services that need the material read it here, and
 * every response only ever carries metadata + a fingerprint.
 */
export interface SecretStore {
  readonly driver: 'memory' | 'env';
  set(ref: SecretRef, secret: string): Promise<void>;
  get(ref: SecretRef): Promise<string | null>;
  delete(ref: SecretRef): Promise<void>;
  fingerprint(secret: string): string;
}

/**
 * Deterministic non-reversible fingerprint used in metadata responses.
 * Keyed HMAC-SHA256 under the fail-closed JWT secret (never a bare hash of
 * the credential, which would be dictionary-attackable), first 32 hex chars.
 */
export function fingerprint(secret: string): string {
  return `fp_${createHmac('sha256', resolveJwtSecret()).update(secret).digest('hex').slice(0, 32)}`;
}

@Injectable()
export class InMemorySecretStore implements SecretStore {
  readonly driver = 'memory' as const;
  private readonly secrets = new Map<string, string>();

  private key(ref: SecretRef): string {
    return `${ref.organizationId}:${ref.connectorId}:${ref.key ?? 'default'}`;
  }

  async set(ref: SecretRef, secret: string): Promise<void> {
    this.secrets.set(this.key(ref), secret);
  }

  async get(ref: SecretRef): Promise<string | null> {
    return this.secrets.get(this.key(ref)) ?? null;
  }

  async delete(ref: SecretRef): Promise<void> {
    this.secrets.delete(this.key(ref));
  }

  fingerprint(secret: string): string {
    return fingerprint(secret);
  }
}

/**
 * Environment-backed store for operator-managed credentials. Reads
 * `WEFT_SECRET_<ORG>_<CONNECTOR>_<KEY>`; writes are only allowed when
 * `WEFT_ALLOW_ENV_SECRET_WRITE=1` (otherwise secrets are managed externally).
 */
@Injectable()
export class EnvSecretStore implements SecretStore {
  readonly driver = 'env' as const;
  private readonly overlay = new Map<string, string>();

  private envName(ref: SecretRef): string {
    const sanitize = (value: string) => value.replace(/[^a-zA-Z0-9]/g, '_').toUpperCase();
    return `WEFT_SECRET_${sanitize(ref.organizationId)}_${sanitize(ref.connectorId)}_${sanitize(ref.key ?? 'DEFAULT')}`;
  }

  async set(ref: SecretRef, secret: string): Promise<void> {
    if (process.env.WEFT_ALLOW_ENV_SECRET_WRITE !== '1') {
      throw new Error('Env secret store is read-only; manage credentials in the deployment environment');
    }
    this.overlay.set(this.envName(ref), secret);
  }

  async get(ref: SecretRef): Promise<string | null> {
    const name = this.envName(ref);
    return this.overlay.get(name) ?? process.env[name] ?? null;
  }

  async delete(ref: SecretRef): Promise<void> {
    this.overlay.delete(this.envName(ref));
  }

  fingerprint(secret: string): string {
    return fingerprint(secret);
  }
}

export function createSecretStore(): SecretStore {
  const store = process.env.WEFT_SECRET_DRIVER === 'env' ? new EnvSecretStore() : new InMemorySecretStore();
  if (store instanceof InMemorySecretStore && process.env.NODE_ENV === 'production') {
    // Loud by design: plaintext in-process storage is dev/test only. No KMS
    // adapter is built in this pass — configure a vault-backed store.
    logger.warn(
      'WEFT secret store is in-memory (plaintext) — configure a vault-backed store',
    );
  }
  return store;
}

export const WEFT_SECRET_STORE = 'WEFT_SECRET_STORE';
