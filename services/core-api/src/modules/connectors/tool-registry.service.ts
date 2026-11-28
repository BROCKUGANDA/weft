import { Inject, Injectable } from '@nestjs/common';
import type { ConnectorCapability } from '@weft/shared-types';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { ConnectorInstanceRecord } from './connectors.repository';
import { CONNECTOR_CATALOG, findCatalogCapability } from './connector-catalog';
import { SecretStore } from './secret-store';

export interface ResolvedTool {
  toolId: string;
  capability: ConnectorCapability;
  provider: string;
  requiresCredential: boolean;
  /** Connector instance (of this org) that supplies the credential, when one exists. */
  connectorId?: string;
}

/**
 * Resolves tool availability per organization: a tool is available when its
 * catalog entry exists and, when the entry requires credentials, at least one
 * authorized connector instance of that provider exists in the organization.
 */
@Injectable()
export class ToolRegistryService {
  constructor(
    @Inject(STORE) private readonly store: TenantStore,
    @Inject('WEFT_SECRET_STORE') private readonly secretStore: SecretStore,
  ) {}

  async resolve(toolId: string, organizationId: string): Promise<ResolvedTool | undefined> {
    const found = findCatalogCapability(toolId);
    if (!found) return undefined;
    const { entry, capability } = found;
    let connectorId: string | undefined;
    if (entry.requiresCredential) {
      const instances = await this.store.list<ConnectorInstanceRecord>('connector_instances', {
        organizationId,
        filters: { provider: entry.provider, state: 'authorized' },
        limit: 1,
      });
      connectorId = instances[0]?.id;
    }
    return {
      toolId,
      capability,
      provider: entry.provider,
      requiresCredential: entry.requiresCredential,
      ...(connectorId ? { connectorId } : {}),
    };
  }

  async availableToolIds(organizationId: string): Promise<string[]> {
    const instances = await this.store.list<ConnectorInstanceRecord>('connector_instances', {
      organizationId,
      limit: 500,
    });
    const ids = new Set<string>();
    for (const entry of CONNECTOR_CATALOG) {
      for (const capability of entry.capabilities) {
        if (!entry.requiresCredential || instances.some((i) => i.provider === entry.provider && i.state === 'authorized')) {
          ids.add(capability.toolId);
        }
      }
    }
    return [...ids];
  }

  /** True when the org holds live credential material for this tool's provider. */
  async hasCredential(toolId: string, organizationId: string): Promise<boolean> {
    const resolved = await this.resolve(toolId, organizationId);
    if (!resolved) return false;
    if (!resolved.requiresCredential) return true;
    if (!resolved.connectorId) return false;
    const secret = await this.secretStore.get({
      organizationId,
      connectorId: resolved.connectorId,
    });
    return secret !== null;
  }
}
