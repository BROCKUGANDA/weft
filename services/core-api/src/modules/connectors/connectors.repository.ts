import { Inject, Injectable } from '@nestjs/common';
import type {
  ConnectorCapability,
  ConnectorCategory,
  ConnectorInstance,
  ConnectorState,
  ToolRun,
} from '@weft/shared-types';
import { STORE, type TenantStore } from '../../repositories/store.symbol';
import type { ListQuery } from '../../repositories/store';
import type { PageRequest, PageResult } from '../../common/pagination';
import { decodeCursor, encodeCursor } from '../../common/pagination';

export interface ConnectorInstanceRecord extends ConnectorInstance {
  id: string;
  organizationId: string;
  capabilities: ConnectorCapability[];
}

export interface CredentialMetadataRecord {
  id: string;
  organizationId: string;
  connectorInstanceId: string;
  kind: 'oauth2' | 'api_key' | 'service_account' | 'none';
  fingerprint: string;
  scopes: string[];
  expiresAt?: string;
  lastRotatedAt?: string;
  createdAt: string;
}

@Injectable()
export class ConnectorsRepository {
  constructor(@Inject(STORE) private readonly store: TenantStore) {}

  async insertInstance(record: ConnectorInstanceRecord): Promise<ConnectorInstanceRecord> {
    await this.store.put('connector_instances', record);
    return record;
  }

  async findInstance(id: string, organizationId: string): Promise<ConnectorInstanceRecord | null> {
    return this.store.get<ConnectorInstanceRecord>('connector_instances', id, organizationId);
  }

  async findAnyInstance(id: string): Promise<ConnectorInstanceRecord | null> {
    return this.store.getAny<ConnectorInstanceRecord>('connector_instances', id);
  }

  async patchInstance(
    id: string,
    organizationId: string,
    patch: Partial<ConnectorInstanceRecord>,
  ): Promise<ConnectorInstanceRecord | null> {
    const updated = await this.store.patch('connector_instances', id, organizationId, patch as Record<string, unknown>);
    return updated ? this.findInstance(id, organizationId) : null;
  }

  async removeInstance(id: string, organizationId: string): Promise<boolean> {
    return this.store.remove('connector_instances', id, organizationId);
  }

  async listInstances(
    organizationId: string,
    request: PageRequest & { filters?: ListQuery['filters'] },
  ): Promise<PageResult<ConnectorInstanceRecord>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<ConnectorInstanceRecord>('connector_instances', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: request.filters,
      search: request.search,
      searchField: 'displayName',
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }

  async insertCredentialMetadata(record: CredentialMetadataRecord): Promise<CredentialMetadataRecord> {
    // Physical columns connector_id/secret_ref are NOT NULL (0001); the
    // domain record names them connectorInstanceId / (secret-store key).
    await this.store.put('connector_credentials_metadata', {
      ...record,
      connectorId: record.connectorInstanceId,
      secretRef: `cred:${record.id}`,
    });
    return record;
  }

  async findCredentialMetadata(
    connectorInstanceId: string,
    organizationId: string,
  ): Promise<CredentialMetadataRecord | null> {
    const rows = await this.store.list<CredentialMetadataRecord>('connector_credentials_metadata', {
      organizationId,
      filters: { connectorInstanceId },
      limit: 1,
    });
    return rows[0] ?? null;
  }

  async removeCredentialMetadata(connectorInstanceId: string, organizationId: string): Promise<void> {
    const metadata = await this.findCredentialMetadata(connectorInstanceId, organizationId);
    if (metadata) {
      await this.store.remove('connector_credentials_metadata', metadata.id, organizationId);
    }
  }

  async listToolRunsByConnector(
    organizationId: string,
    connectorId: string,
    request: PageRequest & { state?: ConnectorState | string },
  ): Promise<PageResult<ToolRun>> {
    const afterId = decodeCursor(request.cursor);
    const rows = await this.store.list<ToolRun>('tool_runs', {
      organizationId,
      afterId,
      limit: request.limit + 1,
      filters: { connectorId, ...(request.state ? { state: request.state } : {}) },
    });
    const hasMore = rows.length > request.limit;
    const items = hasMore ? rows.slice(0, request.limit) : rows;
    const last = items.length > 0 ? items[items.length - 1]!.id : undefined;
    return { items, hasMore, ...(hasMore && last ? { nextCursor: encodeCursor(last) } : {}) };
  }
}

/** Connector category of the stored instance, re-exported for typing convenience. */
export type { ConnectorCategory };
