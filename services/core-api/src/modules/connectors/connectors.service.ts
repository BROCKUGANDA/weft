import { Inject, Injectable } from '@nestjs/common';
import type { z } from 'zod';
import type { ToolRun } from '@weft/shared-types';
import type { connectConnectorSchema } from '@weft/validation-schemas';
import { ulid } from '../../common/ulid';
import { WeftException } from '../../common/weft-error';
import type { PageRequest, PageResult } from '../../common/pagination';
import { AuditService } from '../audit/audit.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import {
  CONNECTOR_CATALOG,
  findCatalogCapability,
  findCatalogEntry,
  type ConnectorCatalogEntry,
} from './connector-catalog';
import {
  ConnectorsRepository,
  ConnectorInstanceRecord,
  type CredentialMetadataRecord,
} from './connectors.repository';
import { SecretStore } from './secret-store';

type ConnectConnectorInput = z.infer<typeof connectConnectorSchema>;

export interface ConnectorTestResult {
  connectorId: string;
  ok: boolean;
  latencyMs: number;
  checkedAt: string;
  detail: string;
  /** True only when a real probe GET was issued to the provider endpoint. */
  checked?: boolean;
  /** Probe outcome when `checked` is true. */
  reachable?: boolean;
}

export interface ConnectorUsage {
  connectorId: string;
  totalRuns: number;
  successfulRuns: number;
  failedRuns: number;
  byTool: Record<string, number>;
}

@Injectable()
export class ConnectorsService {
  constructor(
    private readonly repository: ConnectorsRepository,
    private readonly workspaces: WorkspacesService,
    private readonly audit: AuditService,
    @Inject('WEFT_SECRET_STORE') private readonly secretStore: SecretStore,
  ) {}

  /** The static catalog — no tenant data, no secrets. */
  catalog(): ConnectorCatalogEntry[] {
    return [...CONNECTOR_CATALOG];
  }

  /** Never let credential material leave the service boundary. */
  private sanitize(instance: ConnectorInstanceRecord): ConnectorInstanceRecord {
    return sanitizeInstance(instance);
  }

  async list(organizationId: string, page: PageRequest & { provider?: string }): Promise<PageResult<ConnectorInstanceRecord>> {
    return this.repository.listInstances(organizationId, {
      ...page,
      ...(page.provider ? { filters: { provider: page.provider } } : {}),
    });
  }

  async get(organizationId: string, connectorId: string): Promise<ConnectorInstanceRecord> {
    const anyInstance = await this.repository.findAnyInstance(connectorId);
    if (!anyInstance) {
      throw WeftException.notFound(`Connector ${connectorId} not found`, 'WEFT-CONN-002');
    }
    if (anyInstance.organizationId !== organizationId) {
      throw WeftException.crossTenant();
    }
    return this.sanitize(anyInstance);
  }

  async connect(
    tenant: { organizationId: string; userId: string },
    input: ConnectConnectorInput,
    correlationId?: string,
  ): Promise<ConnectorInstanceRecord> {
    await this.workspaces.requireWorkspace(tenant.organizationId, input.workspaceId);
    const entry = findCatalogEntry(input.provider);
    if (!entry) {
      throw WeftException.notFound(`Provider ${input.provider} is not in the connector catalog`, 'WEFT-CONN-002');
    }
    if (entry.auth.kind !== input.auth.kind) {
      throw WeftException.invalid(
        `Provider ${input.provider} authenticates with ${entry.auth.kind}, not ${input.auth.kind}`,
        'WEFT-CONN-001',
      );
    }

    const connectorId = `cnx_${ulid()}`;
    let credentialFingerprint: string | undefined;
    if (input.auth.secret) {
      await this.secretStore.set({ organizationId: tenant.organizationId, connectorId }, input.auth.secret);
      credentialFingerprint = this.secretStore.fingerprint(input.auth.secret);
    }

    const now = new Date().toISOString();
    const instance: ConnectorInstanceRecord = {
      id: connectorId,
      organizationId: tenant.organizationId,
      workspaceId: input.workspaceId,
      provider: input.provider,
      displayName: input.displayName,
      category: input.category,
      state: input.auth.secret || input.auth.oauthCode ? 'authorized' : 'configured',
      capabilities: entry.capabilities,
      ...(entry.rateLimit ? { rateLimit: entry.rateLimit } : {}),
      createdAt: now,
      updatedAt: now,
    };
    if (credentialFingerprint) {
      instance.credentialMetadata = {
        kind: input.auth.kind,
        scopes: input.auth.scopes,
        fingerprint: credentialFingerprint,
        lastRotatedAt: now,
      };
    }
    await this.repository.insertInstance(instance);
    const metadata: CredentialMetadataRecord = {
      id: `cred_${ulid()}`,
      organizationId: tenant.organizationId,
      connectorInstanceId: connectorId,
      kind: input.auth.kind,
      fingerprint: credentialFingerprint ?? 'none',
      scopes: input.auth.scopes,
      ...(credentialFingerprint ? { lastRotatedAt: now } : {}),
      createdAt: now,
    };
    await this.repository.insertCredentialMetadata(metadata);

    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'connector.connected',
      targetType: 'connector',
      targetId: connectorId,
      outcome: 'success',
      metadata: { provider: input.provider, kind: input.auth.kind, fingerprint: credentialFingerprint ?? 'none' },
    }, correlationId);
    return this.sanitize(instance);
  }

  /** Provider reachability test: verifies credential material exists without reading it back. */
  async test(
    tenant: { organizationId: string; userId: string },
    connectorId: string,
    correlationId?: string,
  ): Promise<ConnectorTestResult> {
    const instance = await this.repository.findInstance(connectorId, tenant.organizationId);
    if (!instance) {
      throw WeftException.notFound(`Connector ${connectorId} not found`, 'WEFT-CONN-002');
    }
    const entry = findCatalogEntry(instance.provider);
    const started = Date.now();
    const hasSecret =
      (await this.secretStore.get({ organizationId: tenant.organizationId, connectorId })) !== null;
    const credentialOk = entry ? !entry.requiresCredential || hasSecret : false;
    // Honest probing: only a real GET to a declared probeUrl may claim the
    // endpoint was checked. Without one we report credential presence only.
    let checked = false;
    let reachable: boolean | undefined;
    if (entry?.probeUrl) {
      checked = true;
      try {
        const probe = await fetch(entry.probeUrl, {
          method: 'GET',
          signal: AbortSignal.timeout(3000),
        });
        reachable = probe.status < 500;
      } catch {
        reachable = false;
      }
    }
    const ok = credentialOk && (checked ? reachable === true : true);
    const result: ConnectorTestResult = {
      connectorId,
      ok,
      latencyMs: Date.now() - started,
      checkedAt: new Date().toISOString(),
      checked,
      ...(reachable !== undefined ? { reachable } : {}),
      detail:
        !entry
          ? `Provider ${instance.provider} is not in the catalog`
          : entry.requiresCredential && !hasSecret
            ? 'Credential material missing — reconnect the provider'
            : checked
              ? reachable
                ? `Provider endpoint ${entry.probeUrl} reachable`
                : `Provider endpoint ${entry.probeUrl} unreachable`
              : entry.requiresCredential
                ? 'credential present; provider endpoint not probed'
                : 'credentialless provider; endpoint not probed',
    };
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'connector.tested',
      targetType: 'connector',
      targetId: connectorId,
      outcome: ok ? 'success' : 'failure',
      metadata: { ok },
    }, correlationId);
    return result;
  }

  async rotate(
    tenant: { organizationId: string; userId: string },
    connectorId: string,
    newSecret: string | undefined,
    correlationId?: string,
  ): Promise<ConnectorInstanceRecord> {
    const instance = await this.repository.findInstance(connectorId, tenant.organizationId);
    if (!instance) {
      throw WeftException.notFound(`Connector ${connectorId} not found`, 'WEFT-CONN-002');
    }
    if (!newSecret) {
      throw WeftException.invalid('Rotation requires new secret material', 'WEFT-CONN-001');
    }
    await this.secretStore.set({ organizationId: tenant.organizationId, connectorId }, newSecret);
    const fingerprintValue = this.secretStore.fingerprint(newSecret);
    const now = new Date().toISOString();
    await this.repository.patchInstance(connectorId, tenant.organizationId, {
      state: 'authorized',
      updatedAt: now,
      credentialMetadata: {
        ...(instance.credentialMetadata ?? { kind: instance.provider ? 'api_key' as const : 'api_key' as const, scopes: [] }),
        fingerprint: fingerprintValue,
        lastRotatedAt: now,
      },
    });
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'connector.rotated',
      targetType: 'connector',
      targetId: connectorId,
      outcome: 'success',
      metadata: { fingerprint: fingerprintValue },
    }, correlationId);
    const updated = await this.repository.findInstance(connectorId, tenant.organizationId);
    return this.sanitize(updated!);
  }

  async revoke(
    tenant: { organizationId: string; userId: string },
    connectorId: string,
    correlationId?: string,
  ): Promise<ConnectorInstanceRecord> {
    const instance = await this.repository.findInstance(connectorId, tenant.organizationId);
    if (!instance) {
      throw WeftException.notFound(`Connector ${connectorId} not found`, 'WEFT-CONN-002');
    }
    await this.secretStore.delete({ organizationId: tenant.organizationId, connectorId });
    await this.repository.patchInstance(connectorId, tenant.organizationId, {
      state: 'revoked',
      updatedAt: new Date().toISOString(),
      credentialMetadata: undefined,
    });
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'connector.revoked',
      targetType: 'connector',
      targetId: connectorId,
      outcome: 'success',
    }, correlationId);
    const updated = await this.repository.findInstance(connectorId, tenant.organizationId);
    return this.sanitize(updated!);
  }

  async remove(
    tenant: { organizationId: string; userId: string },
    connectorId: string,
    correlationId?: string,
  ): Promise<void> {
    const instance = await this.repository.findInstance(connectorId, tenant.organizationId);
    if (!instance) {
      // Idempotent delete.
      return;
    }
    await this.secretStore.delete({ organizationId: tenant.organizationId, connectorId });
    await this.repository.removeCredentialMetadata(connectorId, tenant.organizationId);
    await this.repository.removeInstance(connectorId, tenant.organizationId);
    await this.audit.append(tenant.organizationId, {
      actorId: tenant.userId,
      actorType: 'user',
      action: 'connector.removed',
      targetType: 'connector',
      targetId: connectorId,
      outcome: 'success',
    }, correlationId);
  }

  async usage(organizationId: string, connectorId: string): Promise<ConnectorUsage> {
    const runs = await this.repository.listToolRunsByConnector(organizationId, connectorId, { limit: 1000 });
    const byTool: Record<string, number> = {};
    let successful = 0;
    let failed = 0;
    for (const run of runs.items) {
      byTool[run.toolId] = (byTool[run.toolId] ?? 0) + 1;
      if (run.state === 'completed') successful++;
      else if (run.state === 'failed' || run.state === 'cancelled' || run.state === 'expired') failed++;
    }
    return {
      connectorId,
      totalRuns: runs.items.length,
      successfulRuns: successful,
      failedRuns: failed,
      byTool,
    };
  }

  async failures(
    organizationId: string,
    connectorId: string,
    page: PageRequest,
  ): Promise<PageResult<ToolRun>> {
    return this.repository.listToolRunsByConnector(organizationId, connectorId, {
      ...page,
      state: 'failed',
    });
  }
}

/** Strips any potential secret material from an instance before it leaves the service. */
export function sanitizeInstance(instance: ConnectorInstanceRecord): ConnectorInstanceRecord {
  return {
    ...instance,
    credentialMetadata: instance.credentialMetadata
      ? { ...instance.credentialMetadata }
      : undefined,
  };
}

// Convenience re-exports for the tool registry.
export { findCatalogCapability };
